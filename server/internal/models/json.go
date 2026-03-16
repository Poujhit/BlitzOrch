package models

import (
	"database/sql/driver"
	"fmt"
)

// RawJSON stores arbitrary JSON without forcing a map shape.
type RawJSON []byte

func (j *RawJSON) Scan(value interface{}) error {
	if value == nil {
		*j = nil
		return nil
	}

	switch typed := value.(type) {
	case []byte:
		*j = append((*j)[:0], typed...)
		return nil
	case string:
		*j = append((*j)[:0], typed...)
		return nil
	default:
		return fmt.Errorf("RawJSON.Scan: expected []byte or string, got %T", value)
	}
}

func (j RawJSON) Value() (driver.Value, error) {
	if len(j) == 0 {
		return nil, nil
	}

	return []byte(j), nil
}

func (j RawJSON) MarshalJSON() ([]byte, error) {
	if len(j) == 0 {
		return []byte("null"), nil
	}

	return j, nil
}

func (j *RawJSON) UnmarshalJSON(data []byte) error {
	if j == nil {
		return fmt.Errorf("RawJSON.UnmarshalJSON on nil pointer")
	}

	*j = append((*j)[:0], data...)
	return nil
}
