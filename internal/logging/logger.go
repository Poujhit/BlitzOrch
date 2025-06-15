package logging

import (
	"log"

	"go.uber.org/zap"
	"go.uber.org/zap/zapcore"
)

var Logger *zap.Logger

func InitLogger() {
	var err error
	config := zap.NewDevelopmentConfig() // A good default for development
	config.EncoderConfig.EncodeLevel = zapcore.CapitalColorLevelEncoder
	Logger, err = config.Build()
	if err != nil {
		log.Fatalf("can't initialize zap logger: %v", err)
	}

	defer Logger.Sync() // Flushes buffer, if any
}

// Fatal logs an error message with an error object and any additional Zap fields, then flushes the logger and exits.
func Fatal(msg string, err error, fields ...zap.Field) {
	allLogFields := make([]zap.Field, 0, len(fields)+1)
	if err != nil {
		allLogFields = append(allLogFields, zap.Error(err))
	}
	allLogFields = append(allLogFields, fields...)

	Logger.WithOptions(zap.AddCallerSkip(1)).Error(msg, allLogFields...)
}

// Info logs an info message with any additional Zap fields.

func Info(msg string, fields ...zap.Field) {
	Logger.WithOptions(zap.AddCallerSkip(1)).Info(msg, fields...)
}

// LogInfo logs an info message with any additional regular variables.
func LogInfo(msg string, args ...any) {
	Logger.WithOptions(zap.AddCallerSkip(1)).Sugar().Infof(msg, args...)
}

// LogError logs an error message with any additional regular variables.
func LogError(msg string, args ...any) {
	Logger.WithOptions(zap.AddCallerSkip(1)).Sugar().Errorf(msg, args...)
}

// LogPythonOutput logs Python output/stderr with a specific format for better visibility
func LogPythonOutput(msg string, args ...any) {
	Logger.WithOptions(zap.AddCallerSkip(1)).Sugar().Infof("[PYTHON-OUTPUT] "+msg, args...)
}

// LogWorkerStatus logs worker status updates with a specific format
func LogWorkerStatus(msg string, args ...any) {
	Logger.WithOptions(zap.AddCallerSkip(1)).Sugar().Infof("[WORKER-STATUS] "+msg, args...)
}
