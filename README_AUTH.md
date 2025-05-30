# BlitzOrch Authentication Guide

This guide explains how to use the JWT-based authentication system in BlitzOrch.

## Overview

BlitzOrch now supports user authentication using JWT (JSON Web Tokens). All workflow-related operations require authentication, while user registration and login are public endpoints.

## Authentication Endpoints

### Register a New User

**POST** `/auth/register`

Request body:

```json
{
  "username": "your_username",
  "email": "your_email@example.com",
  "password": "your_password"
}
```

Response:

```json
{
  "success": true,
  "message": "User registered successfully",
  "user": {
    "id": 1,
    "username": "your_username",
    "email": "your_email@example.com",
    "created_at": "2024-01-01T00:00:00Z",
    "updated_at": "2024-01-01T00:00:00Z"
  }
}
```

### Login

**POST** `/auth/login`

Request body:

```json
{
  "username": "your_username",
  "password": "your_password"
}
```

Response:

```json
{
  "success": true,
  "message": "Login successful",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": 1,
    "username": "your_username",
    "email": "your_email@example.com",
    "created_at": "2024-01-01T00:00:00Z",
    "updated_at": "2024-01-01T00:00:00Z"
  }
}
```

## Protected Endpoints

All workflow-related endpoints now require authentication. Include the JWT token in the Authorization header:

```
Authorization: Bearer <your_jwt_token>
```

### Protected Endpoints:

- `POST /workflows` - Create a workflow
- `GET /workflows/{workflow_id}` - Get workflow by ID
- `POST /workflows/{workflow_id}/trigger` - Trigger a workflow
- `GET /instances/{instance_id}/status` - Get workflow status

## Authentication Flow

1. **Register** a new user account using `/auth/register`
2. **Login** to get a JWT token using `/auth/login`
3. **Include the token** in the Authorization header for all subsequent requests to protected endpoints
4. The **UserID is automatically extracted** from the JWT token, so you don't need to provide it in request bodies

## Example Usage

### 1. Register a User

```bash
curl -X POST http://localhost:8080/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "john_doe",
    "email": "john@example.com",
    "password": "secure_password123"
  }'
```

### 2. Login

```bash
curl -X POST http://localhost:8080/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "username": "john_doe",
    "password": "secure_password123"
  }'
```

### 3. Create a Workflow (with authentication)

```bash
curl -X POST http://localhost:8080/workflows \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <your_jwt_token>" \
  -d '{
    "definition": {
      "workflow_id": "my-workflow",
      "name": "My Test Workflow",
      "description": "A test workflow",
      "tasks": [...]
    }
  }'
```

### 4. Trigger a Workflow (with authentication)

```bash
curl -X POST http://localhost:8080/workflows/my-workflow/trigger \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <your_jwt_token>" \
  -d '{
    "initial_context": {
      "param1": "value1"
    }
  }'
```

## Changes from Previous Version

1. **UserID removed from request bodies**: The UserID is now automatically extracted from the JWT token
2. **Authentication required**: All workflow operations now require a valid JWT token
3. **User management**: New endpoints for user registration and login
4. **Automatic user association**: Workflows and instances are automatically associated with the authenticated user

## Security Notes

- JWT tokens expire after 24 hours
- Passwords are securely hashed using bcrypt
- The JWT secret key should be changed in production (currently hardcoded for development)
- User information is stored in the same SQLite database as workflows

## Database Changes

A new `users` table has been added to store user accounts with the following fields:

- `id` (primary key)
- `username` (unique)
- `email` (unique)
- `password` (bcrypt hash)
- `created_at`
- `updated_at`
- `deleted_at` (for soft deletes)
