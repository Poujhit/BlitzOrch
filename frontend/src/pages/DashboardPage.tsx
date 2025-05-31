import { useQuery } from 'react-query';
import { Activity, Server, Workflow, Play, CheckCircle, AlertCircle } from 'lucide-react';
import apiClient from '@/lib/api';
import { cn } from '@/lib/utils';

export default function DashboardPage() {
  const { data: health, isLoading: healthLoading } = useQuery(
    'health',
    () => apiClient.health(),
    {
      refetchInterval: 120000, // Check health every 2 mins
    }
  );

  const { data: pepStatus, isLoading: pepLoading } = useQuery(
    'pep-status',
    () => apiClient.getPEPStatus(),
    {
      refetchInterval: 30000, // Check every 30 seconds
      retry: 2,
    }
  );

  const getPEPStatusInfo = () => {
    if (pepLoading) {
      return {
        value: 'Checking...',
        icon: Server,
        color: 'text-yellow-600',
        bgColor: 'bg-yellow-100',
      };
    }

    if (!pepStatus || !pepStatus.online) {
      return {
        value: 'Offline',
        icon: AlertCircle,
        color: 'text-red-600',
        bgColor: 'bg-red-100',
      };
    }

    return {
      value: 'Online',
      icon: CheckCircle,
      color: 'text-green-600',
      bgColor: 'bg-green-100',
    };
  };

  const pepInfo = getPEPStatusInfo();

  const stats = [
    {
      name: 'System Health',
      value: health?.status === 'OK' ? 'Healthy' : 'Unknown',
      icon: Server,
      color: health?.status === 'OK' ? 'text-green-600' : 'text-gray-400',
      bgColor: health?.status === 'OK' ? 'bg-green-100' : 'bg-gray-100',
    },
    {
      name: 'Python Execution Plane',
      value: pepInfo.value,
      icon: pepInfo.icon,
      color: pepInfo.color,
      bgColor: pepInfo.bgColor,
    },
    {
      name: 'Workflows',
      value: '0',
      icon: Workflow,
      color: 'text-blue-600',
      bgColor: 'bg-blue-100',
    },
    {
      name: 'Running Instances',
      value: '0',
      icon: Play,
      color: 'text-purple-600',
      bgColor: 'bg-purple-100',
    },
    {
      name: 'API Status',
      value: healthLoading ? 'Checking...' : 'Connected',
      icon: Activity,
      color: healthLoading ? 'text-yellow-600' : 'text-green-600',
      bgColor: healthLoading ? 'bg-yellow-100' : 'bg-green-100',
    },
  ];

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
        <p className="mt-2 text-gray-600">
          Welcome to BlitzOrch! Monitor your workflows and system health.
        </p>
      </div>

      {/* Stats grid */}
      <div className="space-y-5">
        {/* Top row - 3 tiles */}
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {stats.slice(0, 3).map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.name}
                className="relative bg-white pt-5 px-4 pb-12 sm:pt-6 sm:px-6 shadow rounded-lg overflow-hidden"
              >
                <div>
                  <div className={cn('absolute p-3 rounded-md', stat.bgColor)}>
                    <Icon className={cn('h-6 w-6', stat.color)} />
                  </div>
                  <p className="ml-16 text-sm font-medium text-gray-500 truncate" title={stat.name}>
                    {stat.name}
                  </p>
                </div>
                <div className="ml-16 pb-6 flex items-baseline">
                  <p className="text-2xl font-semibold text-gray-900">
                    {stat.value}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom row - 2 tiles centered */}
        <div className="flex justify-center">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 max-w-2xl w-full">
            {stats.slice(3, 5).map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={stat.name}
                  className="relative bg-white pt-5 px-4 pb-12 sm:pt-6 sm:px-6 shadow rounded-lg overflow-hidden"
                >
                  <div>
                    <div className={cn('absolute p-3 rounded-md', stat.bgColor)}>
                      <Icon className={cn('h-6 w-6', stat.color)} />
                    </div>
                    <p className="ml-16 text-sm font-medium text-gray-500 truncate" title={stat.name}>
                      {stat.name}
                    </p>
                  </div>
                  <div className="ml-16 pb-6 flex items-baseline">
                    <p className="text-2xl font-semibold text-gray-900">
                      {stat.value}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Quick actions */}
      <div className="mt-8">
        <h2 className="text-lg font-medium text-gray-900 mb-4">Quick Actions</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="relative group bg-white p-6 focus-within:ring-2 focus-within:ring-inset focus-within:ring-primary rounded-lg shadow">
            <div>
              <span className="rounded-lg inline-flex p-3 bg-primary text-primary-foreground">
                <Workflow className="h-6 w-6" />
              </span>
            </div>
            <div className="mt-8">
              <h3 className="text-lg font-medium">
                <a href="/workflows/new" className="focus:outline-none">
                  <span className="absolute inset-0" aria-hidden="true" />
                  Create Workflow
                </a>
              </h3>
              <p className="mt-2 text-sm text-gray-500">
                Build a new workflow with Python tasks and dependencies.
              </p>
            </div>
            <span
              className="pointer-events-none absolute top-6 right-6 text-gray-300 group-hover:text-gray-400"
              aria-hidden="true"
            >
              <svg className="h-6 w-6" fill="currentColor" viewBox="0 0 24 24">
                <path d="m11.293 17.293 1.414 1.414L19.414 12l-6.707-6.707-1.414 1.414L15.586 11H6v2h9.586l-4.293 4.293z" />
              </svg>
            </span>
          </div>

          <div className="relative group bg-white p-6 focus-within:ring-2 focus-within:ring-inset focus-within:ring-primary rounded-lg shadow">
            <div>
              <span className="rounded-lg inline-flex p-3 bg-blue-600 text-white">
                <Play className="h-6 w-6" />
              </span>
            </div>
            <div className="mt-8">
              <h3 className="text-lg font-medium">
                <a href="/instances" className="focus:outline-none">
                  <span className="absolute inset-0" aria-hidden="true" />
                  View Instances
                </a>
              </h3>
              <p className="mt-2 text-sm text-gray-500">
                Monitor running workflow instances and their status.
              </p>
            </div>
            <span
              className="pointer-events-none absolute top-6 right-6 text-gray-300 group-hover:text-gray-400"
              aria-hidden="true"
            >
              <svg className="h-6 w-6" fill="currentColor" viewBox="0 0 24 24">
                <path d="m11.293 17.293 1.414 1.414L19.414 12l-6.707-6.707-1.414 1.414L15.586 11H6v2h9.586l-4.293 4.293z" />
              </svg>
            </span>
          </div>

          <div className="relative group bg-white p-6 focus-within:ring-2 focus-within:ring-inset focus-within:ring-primary rounded-lg shadow">
            <div>
              <span className="rounded-lg inline-flex p-3 bg-green-600 text-white">
                <Activity className="h-6 w-6" />
              </span>
            </div>
            <div className="mt-8">
              <h3 className="text-lg font-medium">
                <a href="/dependencies" className="focus:outline-none">
                  <span className="absolute inset-0" aria-hidden="true" />
                  Manage Dependencies
                </a>
              </h3>
              <p className="mt-2 text-sm text-gray-500">
                Configure Python packages and system dependencies.
              </p>
            </div>
            <span
              className="pointer-events-none absolute top-6 right-6 text-gray-300 group-hover:text-gray-400"
              aria-hidden="true"
            >
              <svg className="h-6 w-6" fill="currentColor" viewBox="0 0 24 24">
                <path d="m11.293 17.293 1.414 1.414L19.414 12l-6.707-6.707-1.414 1.414L15.586 11H6v2h9.586l-4.293 4.293z" />
              </svg>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
} 