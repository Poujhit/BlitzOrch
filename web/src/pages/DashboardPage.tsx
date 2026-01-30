import { useQuery } from 'react-query';
import { Activity, Server, Workflow, CheckCircle, AlertCircle } from 'lucide-react';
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
        bgColor: 'bg-warning/10',
      };
    }

    if (!pepStatus || !pepStatus.online) {
      return {
        value: 'Offline',
        icon: AlertCircle,
        color: 'text-destructive',
        bgColor: 'bg-destructive/10',
      };
    }

    return {
      value: 'Online',
      icon: CheckCircle,
      color: 'text-success',
      bgColor: 'bg-success/10',
    };
  };

  const pepInfo = getPEPStatusInfo();

  const stats = [
    {
      name: 'System Health',
      value: health?.status === 'OK' ? 'Healthy' : 'Unknown',
      icon: Server,
      color: health?.status === 'OK' ? 'text-success' : 'text-muted-foreground',
      bgColor: health?.status === 'OK' ? 'bg-success/10' : 'bg-muted/30',
    },
    {
      name: 'Python Execution Plane',
      value: pepInfo.value,
      icon: pepInfo.icon,
      color: pepInfo.color,
      bgColor: pepInfo.bgColor,
    },
    {
      name: 'API Status',
      value: healthLoading ? 'Checking...' : 'Connected',
      icon: Activity,
      color: healthLoading ? 'text-warning' : 'text-success',
      bgColor: healthLoading ? 'bg-warning/10' : 'bg-success/10',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-card border border-border rounded-lg p-6">
        <div className="flex items-center gap-3 mb-2">
          <h1 className="text-2xl font-semibold text-foreground">Dashboard</h1>
        </div>
        <p className="text-muted-foreground">
          Monitor your workflows and system health
        </p>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.name}
              className="bg-card border border-border rounded-lg p-4 hover:bg-secondary/30 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className={cn('p-2 rounded-lg', stat.bgColor)}>
                  <Icon className={cn('h-5 w-5', stat.color)} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-muted-foreground truncate">
                    {stat.name}
                  </p>
                  <p className="text-lg font-semibold text-foreground">
                    {stat.value}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick actions */}
      <div>
        <h2 className="text-lg font-semibold text-foreground mb-4">Quick Actions</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="group bg-card border border-border rounded-lg p-6 hover:bg-secondary/30 transition-colors">
            <div className="flex items-start gap-4">
              <div className="p-3 bg-primary/10 rounded-lg">
                <Workflow className="h-6 w-6 text-primary" />
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-medium text-foreground mb-2">
                  <a href="/workflows" className="hover:text-primary transition-colors">
                    Manage Workflows
                  </a>
                </h3>
                <p className="text-sm text-muted-foreground">
                  Create, edit, and execute your Python workflows with real-time results.
                </p>
              </div>
            </div>
          </div>

          <div className="group bg-card border border-border rounded-lg p-6 hover:bg-secondary/30 transition-colors">
            <div className="flex items-start gap-4">
              <div className="p-3 bg-success/10 rounded-lg">
                <Activity className="h-6 w-6 text-success" />
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-medium text-foreground mb-2">
                  <a href="/dependencies" className="hover:text-success transition-colors">
                    Manage Dependencies
                  </a>
                </h3>
                <p className="text-sm text-muted-foreground">
                  Configure Python packages and system dependencies for your workflows.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
} 