import { useState } from 'react';
import { useQuery, useQueryClient } from 'react-query';
import { BookOpen, Plus, Box, GitBranch, Archive, Search, Loader2 } from 'lucide-react';
import apiClient from '@/lib/api';
import type { LibraryAssetDetail, LibraryAssetType, LibraryAssetStatus } from '@/types/api';
import { LibraryAssetDrawer } from '@/components/library/LibraryAssetDrawer';

export default function LibraryPage() {
  const queryClient = useQueryClient();
  const [assetTypeFilter, setAssetTypeFilter] = useState<LibraryAssetType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<LibraryAssetStatus>('active');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Drawer state
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [assetToEdit, setAssetToEdit] = useState<LibraryAssetDetail | null>(null);
  const [createType, setCreateType] = useState<LibraryAssetType | null>(null);

  const { data, isLoading } = useQuery(
    ['libraryAssets', assetTypeFilter, statusFilter],
    () => apiClient.listLibraryAssets({
      asset_type: assetTypeFilter === 'all' ? undefined : assetTypeFilter,
      status: statusFilter,
    })
  );

  const rawAssets = data?.assets || [];
  
  // Client-side search filtering
  const assets = rawAssets.filter(asset => 
    asset.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    (asset.description && asset.description.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const openEdit = (asset: LibraryAssetDetail) => {
    setAssetToEdit(asset);
    setCreateType(null);
    setIsDrawerOpen(true);
  };

  const openCreate = (type: LibraryAssetType) => {
    setCreateType(type);
    setAssetToEdit(null);
    setIsDrawerOpen(true);
  };

  const handleSaved = () => {
    queryClient.invalidateQueries('libraryAssets');
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 py-12 px-4 sm:px-6">
      {/* Header */}
      <div className="text-center space-y-4 mb-8">
        <div className="inline-flex items-center justify-center p-4 bg-primary/10 rounded-3xl mb-4 border border-primary/20 shadow-[0_0_40px_theme('colors.primary.DEFAULT/0.2')]">
          <BookOpen className="w-10 h-10 text-primary" />
        </div>
        <h1 className="text-4xl sm:text-5xl font-bold bg-clip-text text-transparent bg-gradient-to-br from-foreground to-foreground/70 tracking-tight">
          Library
        </h1>
        <p className="text-muted-foreground text-lg max-w-2xl mx-auto">
          Manage standalone node templates and reusable workflow templates.
        </p>
      </div>

      {/* Hero Creation Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <button
          onClick={() => openCreate('node_template')}
          className="group relative block bg-gradient-to-br from-sky-500/10 to-transparent border border-sky-500/30 rounded-3xl p-6 sm:p-8 hover:border-sky-500/60 transition-all duration-500 overflow-hidden shadow-lg hover:shadow-2xl hover:shadow-sky-500/20 text-left"
        >
          <div className="absolute top-0 right-0 w-3/4 h-full bg-gradient-to-l from-sky-500/10 to-transparent pointer-events-none group-hover:from-sky-500/20 transition-colors duration-500" />
          <div className="relative z-10 flex items-center gap-5">
            <div className="p-4 bg-sky-500/20 text-sky-400 rounded-2xl border border-sky-500/30 shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)] group-hover:scale-110 transition-transform duration-500 shrink-0">
              <Box className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-foreground mb-1 group-hover:text-sky-400 transition-colors">
                Create Node Template
              </h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Add reusable Python code blocks.
              </p>
            </div>
          </div>
        </button>

        <button
          onClick={() => openCreate('workflow_template')}
          className="group relative block bg-gradient-to-br from-emerald-500/10 to-transparent border border-emerald-500/30 rounded-3xl p-6 sm:p-8 hover:border-emerald-500/60 transition-all duration-500 overflow-hidden shadow-lg hover:shadow-2xl hover:shadow-emerald-500/20 text-left"
        >
          <div className="absolute top-0 right-0 w-3/4 h-full bg-gradient-to-l from-emerald-500/10 to-transparent pointer-events-none group-hover:from-emerald-500/20 transition-colors duration-500" />
          <div className="relative z-10 flex items-center gap-5">
            <div className="p-4 bg-emerald-500/20 text-emerald-400 rounded-2xl border border-emerald-500/30 shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)] group-hover:scale-110 transition-transform duration-500 shrink-0">
              <GitBranch className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-foreground mb-1 group-hover:text-emerald-400 transition-colors">
                Create Workflow Template
              </h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Save pre-configured workflows.
              </p>
            </div>
          </div>
        </button>
      </div>

      {/* Filters and Search */}
      <div className="bg-card/40 backdrop-blur-md border border-border/40 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex bg-black/40 rounded-xl p-1 w-full md:w-auto overflow-x-auto custom-scrollbar">
          {(['all', 'node_template', 'workflow_template'] as const).map((type) => (
            <button
              key={type}
              onClick={() => setAssetTypeFilter(type)}
              className={`px-5 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${
                assetTypeFilter === type
                  ? 'bg-primary/20 text-primary shadow-sm'
                  : 'text-muted-foreground hover:text-foreground hover:bg-white/5'
              }`}
            >
              {type === 'all' ? 'All Assets' : type === 'node_template' ? 'Nodes' : 'Workflows'}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 flex-1 md:justify-end">
          <div className="relative w-full md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input 
              disabled={isLoading && assets.length === 0}
              placeholder="Search assets..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-black/40 border border-white/10 rounded-xl pl-9 pr-4 py-2 text-sm text-white focus:outline-none focus:border-primary/40 transition-colors"
            />
          </div>
          
          <div className="flex bg-black/40 rounded-xl p-1 shrink-0">
             <button
               onClick={() => setStatusFilter('active')}
               className={`px-3 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all ${
                 statusFilter === 'active' ? 'bg-white/10 text-white' : 'text-white/40 hover:text-white/80'
               }`}
             >
               Active
             </button>
             <button
               onClick={() => setStatusFilter('archived')}
               className={`px-3 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider transition-all ${
                 statusFilter === 'archived' ? 'bg-white/10 text-white' : 'text-white/40 hover:text-white/80'
               }`}
             >
               Archived
             </button>
          </div>
        </div>
      </div>

      {/* Assets Grid */}
      <div className="space-y-4">
        {isLoading ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-8 w-8 text-primary animate-spin" />
          </div>
        ) : assets.length === 0 ? (
          <div className="text-center py-20 bg-card/20 border border-dashed border-border/40 rounded-3xl">
            <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mx-auto mb-4">
               {statusFilter === 'archived' ? <Archive className="w-6 h-6 text-white/20" /> : <Box className="w-6 h-6 text-white/20" />}
            </div>
            <h3 className="text-xl font-bold text-foreground">No assets found</h3>
            <p className="text-muted-foreground mt-2 max-w-sm mx-auto">
              {searchQuery ? "Try adjusting your search query or filters." : "Create your first library asset to get started."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {assets.map((asset) => (
              <button
                key={asset.id}
                onClick={() => openEdit(asset)}
                className="group text-left bg-card/60 backdrop-blur-lg border border-border/40 rounded-2xl p-5 hover:bg-card hover:border-primary/40 hover:shadow-xl hover:shadow-primary/5 transition-all duration-300 flex flex-col h-full"
              >
                <div className="flex items-start justify-between mb-3">
                  <div className={`p-2 rounded-xl shrink-0 ${asset.asset_type === 'node_template' ? 'bg-sky-500/10 text-sky-400' : 'bg-emerald-500/10 text-emerald-400'}`}>
                    {asset.asset_type === 'node_template' ? <Box className="w-5 h-5" /> : <GitBranch className="w-5 h-5" />}
                  </div>
                  {asset.status === 'archived' && (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-500/80 bg-amber-500/10 px-2 py-1 rounded-md">
                      Archived
                    </span>
                  )}
                </div>
                
                <h3 className="text-lg font-bold text-foreground mb-2 group-hover:text-primary transition-colors line-clamp-1">
                  {asset.name}
                </h3>
                
                <p className="text-sm text-muted-foreground line-clamp-2 mb-6 flex-1">
                  {asset.description || 'No description provided.'}
                </p>
                
                <div className="flex items-center justify-between text-xs text-muted-foreground/60 mt-auto pt-4 border-t border-white/5">
                  <span className="uppercase tracking-widest font-semibold flex items-center gap-1.5">
                    {asset.asset_type === 'node_template' ? (
                       <><Box className="w-3 h-3" /> Node</>
                    ) : (
                       <><GitBranch className="w-3 h-3" /> Workflow</>
                    )}
                  </span>
                  <span>
                    {new Date(asset.updated_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <LibraryAssetDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        assetToEdit={assetToEdit}
        createType={createType}
        onSaved={handleSaved}
      />
    </div>
  );
}
