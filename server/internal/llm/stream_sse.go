package llm

import (
	"bufio"
	"errors"
	"io"
	"strings"
)

var errStopSSE = errors.New("stop sse stream")

// consumeSSEStream parses an SSE response body and invokes handler for each event payload.
func consumeSSEStream(r io.Reader, handler func(eventName string, data string) error) error {
	reader := bufio.NewReader(r)

	var eventName string
	var dataLines []string

	flush := func() error {
		if eventName == "" && len(dataLines) == 0 {
			return nil
		}

		data := strings.Join(dataLines, "\n")
		err := handler(eventName, data)
		eventName = ""
		dataLines = nil
		return err
	}

	for {
		line, err := reader.ReadString('\n')
		if err != nil && !errors.Is(err, io.EOF) {
			return err
		}

		line = strings.TrimRight(line, "\r\n")

		if line == "" {
			if flushErr := flush(); flushErr != nil {
				return flushErr
			}
		} else if strings.HasPrefix(line, ":") {
			// Keep-alive comment, ignore.
		} else if strings.HasPrefix(line, "event:") {
			eventName = strings.TrimSpace(strings.TrimPrefix(line, "event:"))
		} else if strings.HasPrefix(line, "data:") {
			dataLines = append(dataLines, strings.TrimSpace(strings.TrimPrefix(line, "data:")))
		}

		if errors.Is(err, io.EOF) {
			break
		}
	}

	return flush()
}
