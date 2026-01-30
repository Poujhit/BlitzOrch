package workflow

import (
	"context"
	"errors"
	"fmt"
	"os"
	"time"

	"blitzorch/internal/models"
	"blitzorch/internal/logging"

	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

var (
	// JWT secret key - in production, this should come from environment variables
	jwtSecretKey = os.Getenv("JWT_SECRET_KEY")
	// Token expiration time
	tokenExpirationTime = 24 * time.Hour
)

// RegisterUser creates a new user account
func (m *Manager) RegisterUser(ctx context.Context, req *models.RegisterRequest) (*models.User, error) {
	// Validate input
	if req.Username == "" || req.Email == "" || req.Password == "" {
		return nil, fmt.Errorf("username, email, and password are required")
	}

	// Check if user already exists
	var existingUser models.UserDB
	if err := m.db.WithContext(ctx).Where("username = ? OR email = ?", req.Username, req.Email).First(&existingUser).Error; err == nil {
		return nil, fmt.Errorf("user with this username or email already exists")
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, fmt.Errorf("failed to check for existing user: %w", err)
	}

	// Hash password
	hashedPassword, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		return nil, fmt.Errorf("failed to hash password: %w", err)
	}

	// Create user
	userDB := &models.UserDB{
		Username: req.Username,
		Email:    req.Email,
		Password: string(hashedPassword),
	}

	if err := m.db.WithContext(ctx).Create(userDB).Error; err != nil {
		return nil, fmt.Errorf("failed to create user: %w", err)
	}

	// Convert to API user model
	user := &models.User{
		ID:        userDB.ID,
		Username:  userDB.Username,
		Email:     userDB.Email,
		CreatedAt: userDB.CreatedAt,
		UpdatedAt: userDB.UpdatedAt,
	}

	logging.LogInfo("User '%s' registered successfully with ID %d", user.Username, user.ID)
	return user, nil
}

// LoginUser authenticates a user and returns a JWT token
func (m *Manager) LoginUser(ctx context.Context, req *models.LoginRequest) (*models.User, string, error) {
	// Validate input
	if req.Username == "" || req.Password == "" {
		return nil, "", fmt.Errorf("username and password are required")
	}

	// Find user by username
	var userDB models.UserDB
	if err := m.db.WithContext(ctx).Where("username = ?", req.Username).First(&userDB).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, "", fmt.Errorf("invalid username or password")
		}
		return nil, "", fmt.Errorf("failed to retrieve user: %w", err)
	}

	// Verify password
	if err := bcrypt.CompareHashAndPassword([]byte(userDB.Password), []byte(req.Password)); err != nil {
		return nil, "", fmt.Errorf("invalid username or password")
	}

	// Generate JWT token
	token, err := m.generateJWTToken(&userDB)
	if err != nil {
		return nil, "", fmt.Errorf("failed to generate token: %w", err)
	}

	// Convert to API user model
	user := &models.User{
		ID:        userDB.ID,
		Username:  userDB.Username,
		Email:     userDB.Email,
		CreatedAt: userDB.CreatedAt,
		UpdatedAt: userDB.UpdatedAt,
	}

	logging.LogInfo("User '%s' logged in successfully", user.Username)
	return user, token, nil
}

// GetUserByID retrieves a user by ID
func (m *Manager) GetUserByID(ctx context.Context, userID uint) (*models.User, error) {
	var userDB models.UserDB
	if err := m.db.WithContext(ctx).First(&userDB, userID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, fmt.Errorf("user not found")
		}
		return nil, fmt.Errorf("failed to retrieve user: %w", err)
	}

	user := &models.User{
		ID:        userDB.ID,
		Username:  userDB.Username,
		Email:     userDB.Email,
		CreatedAt: userDB.CreatedAt,
		UpdatedAt: userDB.UpdatedAt,
	}

	return user, nil
}

// ValidateJWTToken validates a JWT token and returns the claims
func (m *Manager) ValidateJWTToken(tokenString string) (*models.JWTClaims, error) {
	token, err := jwt.ParseWithClaims(tokenString, &models.JWTClaims{}, func(token *jwt.Token) (interface{}, error) {
		// Validate the signing method
		if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", token.Header["alg"])
		}
		return []byte(jwtSecretKey), nil
	})

	if err != nil {
		return nil, fmt.Errorf("invalid token: %w", err)
	}

	if claims, ok := token.Claims.(*models.JWTClaims); ok && token.Valid {
		return claims, nil
	}

	return nil, fmt.Errorf("invalid token claims")
}

// generateJWTToken creates a JWT token for a user
func (m *Manager) generateJWTToken(user *models.UserDB) (string, error) {
	claims := &models.JWTClaims{
		UserID:   user.ID,
		Username: user.Username,
		Email:    user.Email,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(tokenExpirationTime)),
			IssuedAt:  jwt.NewNumericDate(time.Now()),
			NotBefore: jwt.NewNumericDate(time.Now()),
			Issuer:    "BlitzOrch",
			Subject:   fmt.Sprintf("user-%d", user.ID),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	tokenString, err := token.SignedString([]byte(jwtSecretKey))
	if err != nil {
		return "", fmt.Errorf("failed to sign token: %w", err)
	}

	return tokenString, nil
}
