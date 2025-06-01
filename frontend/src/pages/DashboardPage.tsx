import { useQuery } from 'react-query';
import { Activity, Server, Workflow, Play, CheckCircle, AlertCircle, Sparkles } from 'lucide-react';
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
        color: 'text-warning',
        bgColor: 'bg-gradient-to-br from-warning/20 to-warning/10',
        ringColor: 'ring-warning/30',
      };
    }

    if (!pepStatus || !pepStatus.online) {
      return {
        value: 'Offline',
        icon: AlertCircle,
        color: 'text-destructive',
        bgColor: 'bg-gradient-to-br from-destructive/20 to-destructive/10',
        ringColor: 'ring-destructive/30',
      };
    }

    return {
      value: 'Online',
      icon: CheckCircle,
      color: 'text-success',
      bgColor: 'bg-gradient-to-br from-success/20 to-success/10',
      ringColor: 'ring-success/30',
    };
  };

  const pepInfo = getPEPStatusInfo();

  const stats = [
    {
      name: 'System Health',
      value: health?.status === 'OK' ? 'Healthy' : 'Unknown',
      icon: Server,
      color: health?.status === 'OK' ? 'text-success' : 'text-muted-foreground',
      bgColor: health?.status === 'OK' ? 'bg-gradient-to-br from-success/20 to-success/10' : 'bg-muted',
      ringColor: health?.status === 'OK' ? 'ring-success/30' : 'ring-border',
    },
    {
      name: 'Python Execution Plane',
      value: pepInfo.value,
      icon: pepInfo.icon,
      color: pepInfo.color,
      bgColor: pepInfo.bgColor,
      ringColor: pepInfo.ringColor,
    },
    {
      name: 'Workflows',
      value: '0',
      icon: Workflow,
      color: 'text-primary',
      bgColor: 'bg-gradient-to-br from-primary/20 to-primary/10',
      ringColor: 'ring-primary/30',
    },
    {
      name: 'Running Instances',
      value: '0',
      icon: Play,
      color: 'text-accent',
      bgColor: 'bg-gradient-to-br from-accent/20 to-accent/10',
      ringColor: 'ring-accent/30',
    },
    {
      name: 'API Status',
      value: healthLoading ? 'Checking...' : 'Connected',
      icon: Activity,
      color: healthLoading ? 'text-warning' : 'text-success',
      bgColor: healthLoading ? 'bg-gradient-to-br from-warning/20 to-warning/10' : 'bg-gradient-to-br from-success/20 to-success/10',
      ringColor: healthLoading ? 'ring-warning/30' : 'ring-success/30',
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header with gradient */}
      <div className="relative mb-8 p-6 rounded-2xl bg-gradient-to-br from-card via-surface to-card border border-border/40 backdrop-blur-xl overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-primary/5 via-accent/5 to-info/5 animate-pulse"></div>
        <div className="relative z-10">
          <div className="flex items-center space-x-3 mb-2">
            <Sparkles className="h-8 w-8 text-accent animate-pulse" />
            <h1 className="text-4xl font-bold bg-gradient-to-r from-foreground via-primary to-accent bg-clip-text text-transparent">
              Dashboard
            </h1>
          </div>
          <p className="text-lg text-muted-foreground">
            Welcome to BlitzOrch! Monitor your workflows and system health.
          </p>
        </div>
      </div>

      {/* Stats grid */}
      <div className="space-y-6">
        {/* Top row - 3 tiles */}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {stats.slice(0, 3).map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.name}
                className="group relative bg-gradient-to-br from-card via-surface to-card border border-border/40 pt-6 px-6 pb-8 shadow-lg rounded-2xl overflow-hidden hover:shadow-xl transition-all duration-300 hover:-translate-y-1 backdrop-blur-xl"
              >
                <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-accent/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                <div className="relative z-10">
                  <div className={cn('absolute p-4 rounded-2xl ring-2 backdrop-blur-sm', stat.bgColor, stat.ringColor)}>
                    <Icon className={cn('h-6 w-6 drop-shadow-sm', stat.color)} />
                  </div>
                  <p className="ml-20 text-sm font-semibold text-muted-foreground truncate mb-2" title={stat.name}>
                    {stat.name}
                  </p>
                  <div className="ml-20 flex items-baseline">
                    <p className="text-3xl font-bold text-foreground tracking-tight">
                      {stat.value}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom row - 2 tiles centered */}
        <div className="flex justify-center">
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 max-w-3xl w-full">
            {stats.slice(3, 5).map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={stat.name}
                  className="group relative bg-gradient-to-br from-card via-surface to-card border border-border/40 pt-6 px-6 pb-8 shadow-lg rounded-2xl overflow-hidden hover:shadow-xl transition-all duration-300 hover:-translate-y-1 backdrop-blur-xl"
                >
                  <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-accent/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                  <div className="relative z-10">
                    <div className={cn('absolute p-4 rounded-2xl ring-2 backdrop-blur-sm', stat.bgColor, stat.ringColor)}>
                      <Icon className={cn('h-6 w-6 drop-shadow-sm', stat.color)} />
                    </div>
                    <p className="ml-20 text-sm font-semibold text-muted-foreground truncate mb-2" title={stat.name}>
                      {stat.name}
                    </p>
                    <div className="ml-20 flex items-baseline">
                      <p className="text-3xl font-bold text-foreground tracking-tight">
                        {stat.value}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Quick actions */}
      <div className="mt-12">
        <h2 className="text-2xl font-bold text-foreground mb-6 flex items-center space-x-3">
          <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">Quick Actions</span>
          <div className="h-1 flex-1 bg-gradient-to-r from-primary/20 via-accent/20 to-transparent rounded-full"></div>
        </h2>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <div className="group relative bg-gradient-to-br from-card via-surface to-card border border-border/40 p-8 focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring rounded-2xl shadow-lg hover:shadow-xl transition-all duration-300 hover:-translate-y-1 backdrop-blur-xl overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-primary/10 via-transparent to-primary/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
            <div className="relative z-10">
              <div className="mb-6">
                <span className="rounded-2xl inline-flex p-4 bg-gradient-to-br from-primary to-primary/80 text-primary-foreground shadow-lg ring-2 ring-primary/20">
                  <Workflow className="h-7 w-7" />
                </span>
              </div>
              <div>
                <h3 className="text-xl font-bold text-foreground mb-3">
                  <a href="/workflows/new" className="focus:outline-none hover:text-primary transition-colors">
                    <span className="absolute inset-0" aria-hidden="true" />
                    Create Workflow
                  </a>
                </h3>
                <p className="text-muted-foreground leading-relaxed">
                  Build a new workflow with Python tasks and dependencies.
                </p>
              </div>
              <span
                className="pointer-events-none absolute top-6 right-6 text-muted-foreground group-hover:text-primary transition-all duration-300 group-hover:scale-110"
                aria-hidden="true"
              >
                <svg className="h-6 w-6" fill="currentColor" viewBox="0 0 24 24">
                  <path d="m11.293 17.293 1.414 1.414L19.414 12l-6.707-6.707-1.414 1.414L15.586 11H6v2h9.586l-4.293 4.293z" />
                </svg>
              </span>
            </div>
          </div>

          <div className="group relative bg-gradient-to-br from-card via-surface to-card border border-border/40 p-8 focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring rounded-2xl shadow-lg hover:shadow-xl transition-all duration-300 hover:-translate-y-1 backdrop-blur-xl overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-info/10 via-transparent to-info/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
            <div className="relative z-10">
              <div className="mb-6">
                <span className="rounded-2xl inline-flex p-4 bg-gradient-to-br from-info to-info/80 text-info-foreground shadow-lg ring-2 ring-info/20">
                  <Play className="h-7 w-7" />
                </span>
              </div>
              <div>
                <h3 className="text-xl font-bold text-foreground mb-3">
                  <a href="/instances" className="focus:outline-none hover:text-info transition-colors">
                    <span className="absolute inset-0" aria-hidden="true" />
                    View Instances
                  </a>
                </h3>
                <p className="text-muted-foreground leading-relaxed">
                  Monitor running workflow instances and their status.
                </p>
              </div>
              <span
                className="pointer-events-none absolute top-6 right-6 text-muted-foreground group-hover:text-info transition-all duration-300 group-hover:scale-110"
                aria-hidden="true"
              >
                <svg className="h-6 w-6" fill="currentColor" viewBox="0 0 24 24">
                  <path d="m11.293 17.293 1.414 1.414L19.414 12l-6.707-6.707-1.414 1.414L15.586 11H6v2h9.586l-4.293 4.293z" />
                </svg>
              </span>
            </div>
          </div>

          <div className="group relative bg-gradient-to-br from-card via-surface to-card border border-border/40 p-8 focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring rounded-2xl shadow-lg hover:shadow-xl transition-all duration-300 hover:-translate-y-1 backdrop-blur-xl overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-success/10 via-transparent to-success/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
            <div className="relative z-10">
              <div className="mb-6">
                <span className="rounded-2xl inline-flex p-4 bg-gradient-to-br from-success to-success/80 text-success-foreground shadow-lg ring-2 ring-success/20">
                  <Activity className="h-7 w-7" />
                </span>
              </div>
              <div>
                <h3 className="text-xl font-bold text-foreground mb-3">
                  <a href="/dependencies" className="focus:outline-none hover:text-success transition-colors">
                    <span className="absolute inset-0" aria-hidden="true" />
                    Manage Dependencies
                  </a>
                </h3>
                <p className="text-muted-foreground leading-relaxed">
                  Configure Python packages and system dependencies.
                </p>
              </div>
              <span
                className="pointer-events-none absolute top-6 right-6 text-muted-foreground group-hover:text-success transition-all duration-300 group-hover:scale-110"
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
    </div>
  );
} 