import { useQuery } from 'react-query';
import { Activity, Server, Workflow, Layers, Clock, ArrowRight, Play, Edit3 } from 'lucide-react';
import { Link } from 'react-router-dom';
import apiClient from '@/lib/api';
import { cn } from '@/lib/utils';
import { formatDistanceToNow } from 'date-fns';

export default function DashboardPage() {
  const { data: health, isLoading: healthLoading } = useQuery(
    'health',
    () => apiClient.health(),
    { refetchInterval: 120000 }
  );

  const { data: workflows, isLoading: workflowsLoading } = useQuery(
    'workflows',
    () => apiClient.listWorkflows()
  );

  const { data: nodeTypesData, isLoading: nodeTypesLoading } = useQuery(
    'nodeTypes',
    () => apiClient.getNodeTypes()
  );

  const stats = [
    {
      name: 'System Health',
      value: health?.status === 'OK' ? 'Healthy' : 'Unknown',
      icon: Server,
      color: health?.status === 'OK' ? 'text-success' : 'text-muted-foreground',
      bgColor: health?.status === 'OK' ? 'bg-success/10' : 'bg-muted/30',
      borderColor: health?.status === 'OK' ? 'border-success/20' : 'border-border/40',
    },
    {
      name: 'API Status',
      value: healthLoading ? 'Checking...' : 'Connected',
      icon: Activity,
      color: healthLoading ? 'text-warning' : 'text-primary',
      bgColor: healthLoading ? 'bg-warning/10' : 'bg-primary/10',
      borderColor: healthLoading ? 'border-warning/20' : 'border-primary/20',
    },
    {
      name: 'Total Workflows',
      value: workflowsLoading ? '...' : (workflows?.length || 0).toString(),
      icon: Workflow,
      color: 'text-indigo-400',
      bgColor: 'bg-indigo-400/10',
      borderColor: 'border-indigo-400/20',
    },
    {
      name: 'Available Integrations',
      value: nodeTypesLoading ? '...' : (nodeTypesData?.count || 0).toString(),
      icon: Layers,
      color: 'text-fuchsia-400',
      bgColor: 'bg-fuchsia-400/10',
      borderColor: 'border-fuchsia-400/20',
    },
  ];

  // Get top 4 most recently updated/created workflows
  const recentWorkflows = workflows
    ? [...workflows]
      .sort((a, b) => {
        const dateA = new Date(a.updated_at || a.created_at || 0).getTime();
        const dateB = new Date(b.updated_at || b.created_at || 0).getTime();
        return dateB - dateA;
      })
      .slice(0, 4)
    : [];

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-700 pb-12">
      {/* Header */}
      <div className="relative overflow-hidden bg-card/60 backdrop-blur-xl border border-border/40 rounded-3xl p-8 sm:p-10 shadow-2xl group">
        <div className="absolute top-0 right-0 w-2/3 h-full bg-gradient-to-l from-primary/10 via-primary/5 to-transparent pointer-events-none group-hover:opacity-100 transition-opacity duration-700" />
        <div className="absolute -left-20 -top-20 w-60 h-60 bg-primary/20 rounded-full blur-[80px] opacity-50 pointer-events-none group-hover:opacity-80 transition-opacity duration-700" />
        <div className="relative z-10">
          <h1 className="text-3xl sm:text-4xl font-extrabold bg-clip-text text-transparent bg-gradient-to-br from-foreground via-foreground/90 to-foreground/60 tracking-tight mb-3">
            Welcome back to BlitzOrch
          </h1>
          <p className="text-muted-foreground text-lg max-w-2xl font-medium">
            Monitor system performance, discover available integrations, and orchestrate your active workflows seamlessly.
          </p>
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 delay-100 animate-in fade-in slide-in-from-bottom-4 fill-mode-backwards">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.name}
              className={cn(
                "group relative bg-card/40 backdrop-blur-md border rounded-2xl p-6 hover:shadow-xl hover:-translate-y-1 transition-all duration-300 overflow-hidden",
                stat.borderColor
              )}
            >
              <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
              <div className="relative z-10 flex flex-col items-start gap-4">
                <div className={cn('p-3 rounded-xl shadow-inner border border-white/10 flex items-center justify-center', stat.bgColor)}>
                  <Icon className={cn('h-6 w-6 dropdown-shadow', stat.color)} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-muted-foreground tracking-wider uppercase mb-1">
                    {stat.name}
                  </p>
                  <p className="text-3xl font-black text-foreground tracking-tight drop-shadow-sm">
                    {stat.value}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8 delay-200 animate-in fade-in slide-in-from-bottom-4 fill-mode-backwards">
        {/* Recent Workflows */}
        <div className="xl:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
              <Clock className="w-5 h-5 text-primary" />
              Recent Workflows
            </h2>
            <Link to="/workflows" className="text-sm font-medium text-primary hover:text-primary/80 flex items-center gap-1 transition-colors">
              View All <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {workflowsLoading ? (
              [1, 2, 3, 4].map((item) => (
                <div key={item} className="bg-card/40 border border-border/40 rounded-2xl p-6 h-32 animate-pulse" />
              ))
            ) : recentWorkflows.length > 0 ? (
              recentWorkflows.map((wf) => (
                <div
                  key={wf.workflow_id}
                  className="group bg-card/40 backdrop-blur-sm border border-border/40 hover:border-primary/30 rounded-2xl p-5 hover:shadow-lg hover:shadow-primary/5 transition-all duration-300 flex flex-col"
                >
                  <div className="flex justify-between items-start mb-2">
                    <h3 className="font-bold text-foreground truncate max-w-[80%] group-hover:text-primary transition-colors">
                      {wf.name || 'Untitled Workflow'}
                    </h3>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Link
                        to={`/workflows/${wf.workflow_id}`}
                        className="p-1.5 rounded-md hover:bg-primary/20 text-primary transition-colors"
                        title="Edit"
                      >
                        <Edit3 className="w-4 h-4" />
                      </Link>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground line-clamp-2 mb-4 flex-1">
                    {wf.description || 'No description provided.'}
                  </p>
                  <div className="flex items-center justify-between mt-auto">
                    <span className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {wf.updated_at || wf.created_at
                        ? formatDistanceToNow(new Date(wf.updated_at || wf.created_at || 0), { addSuffix: true })
                        : 'Unknown date'}
                    </span>
                    <span className="text-xs px-2 py-1 rounded-full bg-secondary/50 text-secondary-foreground font-medium border border-border/50">
                      {wf.nodes?.length || 0} nodes
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="col-span-full bg-card/30 border border-dashed border-border/60 rounded-2xl p-8 flex flex-col items-center justify-center text-center">
                <div className="p-4 bg-muted/30 rounded-full mb-4">
                  <Workflow className="w-8 h-8 text-muted-foreground" />
                </div>
                <h3 className="text-lg font-bold text-foreground mb-1">No workflows yet</h3>
                <p className="text-sm text-muted-foreground mb-4">Get started by creating your first automated workflow.</p>
                <Link to="/workflows" className="px-4 py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90 transition-colors shadow-lg shadow-primary/20">
                  Create Workflow
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Quick actions sidebar */}
        <div className="space-y-4">
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Play className="w-5 h-5 text-success" />
            Quick Actions
          </h2>
          <div className="flex flex-col gap-4">
            <Link to="/workflows" className="group relative block bg-gradient-to-br from-card/80 to-card/40 backdrop-blur-xl border border-border/40 rounded-2xl p-6 hover:border-primary/50 transition-all duration-500 overflow-hidden shadow-sm hover:shadow-xl hover:shadow-primary/10">
              <div className="absolute -right-8 -top-8 w-32 h-32 bg-primary/10 rounded-full blur-[30px] group-hover:bg-primary/20 transition-colors duration-500" />
              <div className="relative z-10 flex items-start gap-4">
                <div className="p-3 bg-primary/10 text-primary rounded-xl border border-primary/20 shadow-inner group-hover:scale-110 group-hover:rotate-3 transition-transform duration-500">
                  <Workflow className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground mb-1 group-hover:text-primary transition-colors flex items-center">
                    Workflow Canvas
                  </h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Build and connect python nodes visually.
                  </p>
                </div>
              </div>
            </Link>

            <Link to="/dependencies" className="group relative block bg-gradient-to-br from-card/80 to-card/40 backdrop-blur-xl border border-border/40 rounded-2xl p-6 hover:border-fuchsia-500/50 transition-all duration-500 overflow-hidden shadow-sm hover:shadow-xl hover:shadow-fuchsia-500/10">
              <div className="absolute -right-8 -bottom-8 w-32 h-32 bg-fuchsia-500/10 rounded-full blur-[30px] group-hover:bg-fuchsia-500/20 transition-colors duration-500" />
              <div className="relative z-10 flex items-start gap-4">
                <div className="p-3 bg-fuchsia-500/10 text-fuchsia-400 rounded-xl border border-fuchsia-500/20 shadow-inner group-hover:scale-110 group-hover:-rotate-3 transition-transform duration-500">
                  <Layers className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-foreground mb-1 group-hover:text-fuchsia-400 transition-colors">
                    Manage Dependencies
                  </h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Install pip packages globally.
                  </p>
                </div>
              </div>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
} 