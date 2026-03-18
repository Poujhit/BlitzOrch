import { useQuery } from 'react-query';
import { Activity, Server, Workflow, Layers, ArrowRight, ActivitySquare, Terminal, Zap, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import apiClient from '@/lib/api';
import { cn } from '@/lib/utils';
import { formatDistanceToNow } from 'date-fns';

export default function DashboardPage() {
  const { data: health } = useQuery(
    'health',
    () => apiClient.health(),
    { refetchInterval: 60000 }
  );

  const { data: workflows, isLoading: workflowsLoading } = useQuery(
    'workflows',
    () => apiClient.listWorkflows()
  );

  const { data: nodeTypesData, isLoading: nodeTypesLoading } = useQuery(
    'nodeTypes',
    () => apiClient.getNodeTypes()
  );

  const isSystemHealthy = health?.status === 'OK';

  const stats = [
    {
      name: 'System Core',
      value: isSystemHealthy ? 'Online' : 'Degraded',
      subtext: isSystemHealthy ? 'All services operational' : 'Experiencing latency',
      icon: isSystemHealthy ? Server : ActivitySquare,
      color: isSystemHealthy ? 'text-emerald-500' : 'text-amber-500',
      bgColor: isSystemHealthy ? 'bg-emerald-500/10' : 'bg-amber-500/10',
      borderColor: isSystemHealthy ? 'border-emerald-500/20' : 'border-amber-500/20',
      glowBase: isSystemHealthy ? 'from-emerald-500/20' : 'from-amber-500/20',
    },
    {
      name: 'Active Pipelines',
      value: workflowsLoading ? '...' : (workflows?.length || 0).toString(),
      subtext: 'Registered workflows in memory',
      icon: Workflow,
      color: 'text-indigo-500',
      bgColor: 'bg-indigo-500/10',
      borderColor: 'border-indigo-500/20',
      glowBase: 'from-indigo-500/20',
    },
    {
      name: 'Integration Nodes',
      value: nodeTypesLoading ? '...' : (nodeTypesData?.count || 0).toString(),
      subtext: 'Execution capabilities loaded',
      icon: Layers,
      color: 'text-fuchsia-500',
      bgColor: 'bg-fuchsia-500/10',
      borderColor: 'border-fuchsia-500/20',
      glowBase: 'from-fuchsia-500/20',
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
    <div className="relative min-h-[calc(100vh-4rem)] w-full overflow-hidden px-4 py-8 sm:px-8">
      {/* Background ambient animations */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-[10%] -top-[10%] h-[50%] w-[50%] animate-pulse rounded-full bg-primary/5 blur-[120px] duration-10000" />
        <div className="absolute -bottom-[20%] -right-[10%] h-[60%] w-[60%] animate-pulse rounded-full bg-indigo-500/5 blur-[120px] duration-7000" />
      </div>

      <div className="relative z-10 mx-auto max-w-7xl animate-in fade-in slide-in-from-bottom-8 duration-1000">
        {/* Header Hero */}
        <div className="group relative mb-12 overflow-hidden rounded-[2rem] border border-border/40 bg-card/40 p-8 shadow-2xl backdrop-blur-3xl sm:p-12">
          <div className="absolute inset-0 bg-gradient-to-r from-primary/5 via-transparent to-transparent opacity-0 transition-opacity duration-700 group-hover:opacity-100" />
          
          <div className="relative z-10 grid gap-8 lg:grid-cols-[1fr_auto]">
            <div>
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium uppercase tracking-widest text-primary shadow-[0_0_15px_rgba(34,211,238,0.2)]">
                <Activity className="h-3.5 w-3.5 animate-pulse" />
                System Hub
              </div>
              <h1 className="mb-3 text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl lg:text-6xl text-transparent bg-clip-text bg-gradient-to-br from-foreground to-foreground/60">
                Command Center
              </h1>
              <p className="max-w-2xl text-lg text-muted-foreground leading-relaxed font-light">
                Monitor execution infrastructure, analyze node health, and access recent AI orchestration pipelines.
              </p>
            </div>
            
            <div className="flex items-center gap-4 lg:flex-col lg:items-end lg:justify-center">
              <Link to="/workflows" className="group relative flex items-center gap-3 rounded-2xl bg-secondary/50 px-6 py-4 border border-border/50 hover:bg-secondary/80 transition-all hover:scale-105 hover:border-border hover:shadow-xl overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-r from-primary/0 via-primary/5 to-primary/0 translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-1000 pointer-events-none" />
                <div className="rounded-xl bg-primary/20 p-2 text-primary">
                  <Zap className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-foreground">Create Workflow</div>
                  <div className="text-xs text-muted-foreground">Canvas Editor</div>
                </div>
              </Link>
            </div>
          </div>
        </div>

        {/* Telemetry Stats */}
        <div className="mb-12 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {stats.map((stat, idx) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.name}
                className={cn(
                  "group relative overflow-hidden rounded-3xl border border-border/40 bg-card/30 p-6 backdrop-blur-xl transition-all duration-500 hover:-translate-y-1 hover:bg-card/50 hover:shadow-2xl",
                  `delay-[${idx * 100}ms] animate-in fade-in slide-in-from-bottom-4`
                )}
              >
                {/* Dynamic Glow */}
                <div className={cn("absolute -top-24 -right-24 h-48 w-48 rounded-full bg-gradient-to-bl blur-[60px] opacity-20 group-hover:opacity-40 transition-opacity duration-700", stat.glowBase, "to-transparent")} />
                
                <div className="relative z-10">
                  <div className="mb-6 flex items-center justify-between">
                    <div className={cn('flex h-12 w-12 items-center justify-center rounded-2xl border backdrop-blur-md transition-transform duration-500 group-hover:scale-110 group-hover:rotate-3', stat.bgColor, stat.borderColor)}>
                      <Icon className={cn('h-5 w-5 drop-shadow-[0_0_8px_currentColor]', stat.color)} />
                    </div>
                    {/* Tiny visual chart placebo */}
                    <div className="flex h-8 w-16 items-end gap-1 opacity-20 group-hover:opacity-50 transition-opacity">
                      {[40, 70, 45, 90, 65, 80].map((h, i) => (
                        <div key={i} className={cn("w-1.5 rounded-t-sm", stat.bgColor)} style={{ height: `${h}%` }} />
                      ))}
                    </div>
                  </div>
                  
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground/70 mb-1">
                      {stat.name}
                    </h3>
                    <div className="flex items-baseline gap-2">
                      <span className="text-4xl font-black tracking-tight text-foreground drop-shadow-sm">
                        {stat.value}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground font-medium">
                      {stat.subtext}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Workflows Grid */}
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 delay-300">
          <div className="flex items-end justify-between px-2">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-3">
                <Terminal className="h-5 w-5 text-primary/70" />
                Active Workflows
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">Recently modified orchestration pipelines</p>
            </div>
            <Link to="/workflows" className="group flex items-center gap-2 text-sm font-medium text-primary/80 hover:text-primary transition-colors">
              View Directory 
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {workflowsLoading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-44 rounded-3xl border border-border/40 bg-card/20 animate-pulse" />
              ))
            ) : recentWorkflows.length > 0 ? (
              recentWorkflows.map((wf) => (
                <Link
                  key={wf.workflow_id}
                  to={`/workflows/${wf.workflow_id}`}
                  className="group relative flex h-44 flex-col justify-between overflow-hidden rounded-3xl border border-border/40 bg-card/30 p-5 backdrop-blur-xl transition-all duration-300 hover:border-primary/30 hover:bg-card/50 hover:shadow-[0_8px_30px_rgba(0,0,0,0.12)] hover:-translate-y-1"
                >
                  <div className="absolute inset-0 bg-gradient-to-b from-primary/5 to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
                  
                  <div className="relative z-10 flex items-start justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-secondary/80 border border-border group-hover:bg-primary/10 group-hover:border-primary/30 transition-colors">
                      <Workflow className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
                    </div>
                    <ExternalLink className="h-4 w-4 text-muted-foreground/50 group-hover:text-foreground/70 transition-colors" />
                  </div>

                  <div className="relative z-10 mt-4">
                    <h3 className="truncate font-semibold text-foreground/90 group-hover:text-foreground transition-colors">
                      {wf.name || 'Untitled Pipeline'}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                      {wf.description || 'No description provided.'}
                    </p>
                  </div>

                  <div className="relative z-10 mt-4 flex items-center justify-between border-t border-border/30 pt-4">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground/70">
                      {wf.updated_at || wf.created_at
                        ? formatDistanceToNow(new Date(wf.updated_at || wf.created_at || 0), { addSuffix: true })
                        : 'Unknown'}
                    </span>
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary transition-colors border border-border/50">
                      {wf.nodes?.length || 0} Nodes
                    </span>
                  </div>
                </Link>
              ))
            ) : (
              <div className="col-span-full flex flex-col items-center justify-center rounded-3xl border border-dashed border-border/50 bg-card/10 py-16 text-center backdrop-blur-sm">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-secondary/50">
                  <Layers className="h-8 w-8 text-muted-foreground/50" />
                </div>
                <h3 className="text-lg font-bold text-foreground/80">Empty Registry</h3>
                <p className="mt-1 text-sm text-muted-foreground max-w-sm">No workflow sequences detected. Initialize your first orchestration pipeline to see data here.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}