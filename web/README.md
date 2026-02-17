# BlitzOrch Dashboard

A modern React TypeScript dashboard for the BlitzOrch workflow orchestrator. This dashboard provides a beautiful and intuitive interface for managing workflows, monitoring instances, and configuring system dependencies.

## 🚀 Features

### Authentication

- **User Registration & Login**: Secure JWT-based authentication
- **Protected Routes**: Automatic redirection for authenticated/unauthenticated users
- **Session Management**: Persistent login state with automatic token handling

### Dashboard

- **System Health Monitoring**: Real-time health checks and status indicators
- **Quick Actions**: Easy access to common tasks like creating workflows
- **Overview Stats**: Visual representation of system metrics

### Workflow Management

- **Create Workflows**: Visual workflow builder with Python code editor
- **View Workflows**: Browse and search through existing workflows
- **Workflow Details**: Detailed view of workflow definitions and tasks
- **Trigger Execution**: Start workflow instances with custom parameters
- **Static Inputs**: Configure hardcoded inputs directly in the UI
- **Schema Discovery**: Instantly test nodes and discover output schemas (Speedrun)

### Instance Monitoring

- **Real-time Status**: Monitor running workflow instances
- **Execution Logs**: View detailed execution logs and outputs
- **Task Status**: Track individual task progress and results
- **Historical Data**: Access past execution results and performance metrics

### Dependency Management

- **Python Packages**: Manage system-wide Python dependencies
- **Private PyPI**: Support for private package repositories
- **Automatic Restart**: Seamless Worker pool reload after dependency updates

## 🛠️ Tech Stack

- **Framework**: React 18 with TypeScript
- **Build Tool**: Vite for fast development and building
- **Styling**: Tailwind CSS with custom design system
- **Routing**: React Router v6 for client-side navigation
- **State Management**: React Query for server state & React Context for auth
- **Forms**: React Hook Form with Zod validation
- **Icons**: Lucide React for consistent iconography
- **Code Editor**: Monaco Editor for Python code editing
- **HTTP Client**: Axios with interceptors for API communication
- **Notifications**: React Hot Toast for user feedback

## 📁 Project Structure

```
frontend/
├── public/                 # Static assets
├── src/
│   ├── components/        # Reusable UI components
│   │   ├── Layout.tsx     # Main application layout
│   │   └── ProtectedRoute.tsx  # Route protection component
│   ├── contexts/          # React contexts
│   │   └── AuthContext.tsx     # Authentication context
│   ├── lib/              # Utility libraries
│   │   ├── api.ts        # API client with axios
│   │   └── utils.ts      # Utility functions
│   ├── pages/            # Page components
│   │   ├── LoginPage.tsx
│   │   ├── RegisterPage.tsx
│   │   ├── DashboardPage.tsx
│   │   ├── WorkflowsPage.tsx
│   │   ├── CreateWorkflowPage.tsx
│   │   ├── WorkflowDetailPage.tsx
│   │   ├── InstancesPage.tsx
│   │   ├── InstanceDetailPage.tsx
│   │   └── DependenciesPage.tsx
│   ├── types/            # TypeScript type definitions
│   │   └── api.ts        # API response/request types
│   ├── App.tsx           # Main application component
│   ├── main.tsx          # Application entry point
│   └── index.css         # Global styles and CSS variables
├── package.json          # Dependencies and scripts
├── vite.config.ts        # Vite configuration
├── tailwind.config.js    # Tailwind CSS configuration
└── tsconfig.json         # TypeScript configuration
```

## 🚦 Getting Started

### Prerequisites

- Node.js 18+ and npm
- BlitzOrch orchestrator server running on `localhost:8080`

### Installation

1. **Navigate to the frontend directory:**

   ```bash
   cd frontend
   ```

2. **Install dependencies:**

   ```bash
   npm install
   ```

3. **Start the development server:**

   ```bash
   npm run dev
   ```

4. **Open your browser:**
   Navigate to `http://localhost:3000`

### Build for Production

```bash
# Build the application
npm run build

# Preview the production build
npm run preview
```

## 🔧 Configuration

### API Proxy Configuration

The Vite development server is configured to proxy API requests to the BlitzOrch server:

```typescript
// vite.config.ts
server: {
  proxy: {
    '/api': 'http://localhost:8080',
    '/auth': 'http://localhost:8080',
    '/workflows': 'http://localhost:8080',
    '/instances': 'http://localhost:8080',
    '/health': 'http://localhost:8080',
  },
}
```

### Environment Variables

Create a `.env` file for custom configuration:

```env
VITE_API_BASE_URL=http://localhost:8080
```

## 📚 API Integration

The dashboard integrates with all BlitzOrch orchestrator endpoints:

### Public Endpoints

- `POST /auth/register` - User registration
- `POST /auth/login` - User authentication
- `GET /api/dependencies` - Get system dependencies
- `GET /health` - Health check

### Protected Endpoints (require JWT)

- `POST /workflows` - Create workflow
- `GET /workflows/{id}` - Get workflow details
- `PUT /workflows/{id}` - Update workflow
- `DELETE /workflows/{id}` - Delete workflow
- `POST /workflows/{id}/trigger` - Trigger workflow execution
- `GET /instances/{id}/status` - Get instance status
- `GET /nodes/types` - Get available node types
- `POST /nodes/speedrun` - Execute node for schema discovery
- `POST /api/dependencies` - Update dependencies

## 🎨 Design System

The dashboard uses a custom design system built with Tailwind CSS:

### Colors

- **Primary**: Blue theme for main actions and branding
- **Secondary**: Gray theme for secondary actions
- **Success**: Green for successful states
- **Warning**: Yellow for warnings
- **Error**: Red for error states

### Components

- Consistent spacing and typography
- Responsive design for mobile and desktop
- Accessible color contrast ratios
- Loading states and error handling

## 🔐 Authentication Flow

1. **Registration/Login**: User creates account or signs in
2. **JWT Token**: Server returns JWT token on successful authentication
3. **Token Storage**: Token stored in HTTP-only cookies
4. **Request Interceptor**: Axios automatically includes token in requests
5. **Route Protection**: Protected routes redirect to login if unauthenticated
6. **Auto Logout**: Automatic logout on token expiration

## 🚀 Development

### Available Scripts

```bash
# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview

# Run linter
npm run lint
```

### Code Quality

- **TypeScript**: Strict type checking enabled
- **ESLint**: Code linting with React-specific rules
- **Prettier**: Code formatting (recommended to set up in your editor)

## 🔄 Future Enhancements

### Planned Features

- **Workflow Visual Builder**: Drag-and-drop workflow creation
- **Real-time Updates**: WebSocket integration for live updates
- **Advanced Filtering**: Enhanced search and filtering capabilities
- **Export/Import**: Workflow export/import functionality
- **Notifications**: System notifications and alerts
- **Themes**: Dark mode and custom theme support
- **Internationalization**: Multi-language support

### Performance Optimizations

- Code splitting and lazy loading
- Bundle size optimization
- Caching strategies
- Progressive Web App (PWA) features

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/your-feature`
3. Commit your changes: `git commit -am 'Add some feature'`
4. Push to the branch: `git push origin feature/your-feature`
5. Open a Pull Request

## 📄 License

This project is part of the BlitzOrch orchestrator system. See the main project LICENSE file for details.

## 🆘 Support

For issues and questions:

1. Check the main BlitzOrch documentation
2. Search existing GitHub issues
3. Create a new issue with detailed information

---

Built with ❤️ using React, TypeScript, and Tailwind CSS
