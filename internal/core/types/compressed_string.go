package types

import (
	"bytes"
	"compress/gzip"
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"io"
)

// CompressedString is a type that stores a string in a compressed format (gzip)
// and handles its own JSON marshaling/unmarshaling and SQL scanning/valuing.
type CompressedString struct {
	compressedData []byte
}

// NewCompressedString creates a new CompressedString from a plain string.
// It compresses the input string using gzip.
func NewCompressedString(data string) (*CompressedString, error) {
	if data == "" {
		// Store as nil or empty slice? For DB, nil is often preferred for "no data".
		// For IsEmpty() and String(), len == 0 is the check.
		return &CompressedString{compressedData: nil}, nil
	}
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	if _, err := gz.Write([]byte(data)); err != nil {
		return nil, err
	}
	if err := gz.Close(); err != nil {
		return nil, err
	}
	return &CompressedString{compressedData: buf.Bytes()}, nil
}

// String decompresses the data and returns it as a plain string.
func (cs *CompressedString) String() (string, error) {
	if len(cs.compressedData) == 0 {
		return "", nil
	}
	buf := bytes.NewBuffer(cs.compressedData)
	gz, err := gzip.NewReader(buf)
	if err != nil {
		return "", fmt.Errorf("failed to create gzip reader: %w", err)
	}
	defer gz.Close()
	data, err := io.ReadAll(gz)
	if err != nil {
		return "", fmt.Errorf("failed to read decompressed data: %w", err)
	}
	return string(data), nil
}

// MarshalJSON implements the json.Marshaler interface.
// It base64 encodes the compressed data for JSON compatibility.
func (cs *CompressedString) MarshalJSON() ([]byte, error) {
	if cs.compressedData == nil {
		return json.Marshal(nil) // Marshals to JSON null
	}
	// When CompressedString is part of a larger struct being marshaled to JSON,
	// its compressedData ([]byte) will be base64 encoded by default by json.Marshal.
	return json.Marshal(cs.compressedData)
}

// UnmarshalJSON implements the json.Unmarshaler interface.
// It expects the input to be base64 encoded compressed data.
func (cs *CompressedString) UnmarshalJSON(data []byte) error {
	var b []byte
	// The data coming from json.Unmarshal for a field of this type will be the
	// JSON representation of what MarshalJSON returned (e.g., a base64 string).
	// So, we need to unmarshal that JSON representation into a []byte.
	if err := json.Unmarshal(data, &b); err != nil {
		return err
	}
	cs.compressedData = b
	return nil
}

// IsEmpty checks if the compressed string is empty or uninitialized.
func (cs *CompressedString) IsEmpty() bool {
	return len(cs.compressedData) == 0
}

// Value implements the driver.Valuer interface for database storage.
// This allows GORM to store the compressedData directly into a BLOB.
func (cs CompressedString) Value() (driver.Value, error) {
	if len(cs.compressedData) == 0 {
		return nil, nil // Store as SQL NULL if empty
	}
	return cs.compressedData, nil
}

// Scan implements the sql.Scanner interface for database retrieval.
// This allows GORM to read a BLOB directly into compressedData.
func (cs *CompressedString) Scan(value interface{}) error {
	if value == nil {
		cs.compressedData = nil
		return nil
	}
	bytesValue, ok := value.([]byte)
	if !ok {
		return fmt.Errorf("CompressedString.Scan: expected []byte from DB, got %T", value)
	}
	cs.compressedData = bytesValue
	return nil
}
