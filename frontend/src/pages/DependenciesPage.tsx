import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from 'react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import {
  Package,
  Plus,
  Trash2,
  RefreshCw,
  AlertTriangle,
  CheckCircle,
  Info,
  Edit
} from 'lucide-react';
import apiClient from '@/lib/api';
import type { PipPackage } from '@/types/api';

const dependencySchema = z.object({
  name: z.string().min(1, 'Package name is required'),
  version: z.string().optional(),
  source: z.string().url('Must be a valid URL').optional().or(z.literal('')),
  username: z.string().optional(),
  password: z.string().optional(),
});

type DependencyFormData = z.infer<typeof dependencySchema>;

export default function DependenciesPage() {
  const [isAddingDependency, setIsAddingDependency] = useState(false);
  const queryClient = useQueryClient();

  const { data: dependenciesData, isLoading, error } = useQuery(
    'dependencies',
    () => apiClient.getDependencies(),
    {
      refetchInterval: 30000, // Refresh every 30 seconds
    }
  );

  const upsertMutation = useMutation(
    (dependencies: PipPackage[]) => apiClient.upsertDependencies({ dependencies }),
    {
      onSuccess: (data) => {
        toast.success(data.message);
        queryClient.invalidateQueries('dependencies');
        setIsAddingDependency(false);
        reset();
      },
      onError: (error: any) => {
        toast.error(error.response?.data || 'Failed to update dependencies');
      },
    }
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
    watch,
  } = useForm<DependencyFormData>({
    resolver: zodResolver(dependencySchema),
  });

  const watchedSource = watch('source');
  const isPrivateRepo = watchedSource && watchedSource.trim() !== '';

  const dependencies = dependenciesData?.dependencies || [];

  const onSubmit = async (data: DependencyFormData) => {
    const newDependency: PipPackage = {
      name: data.name,
      version: data.version || undefined,
      source: data.source || undefined,
      username: data.username || undefined,
      password: data.password || undefined,
    };

    // Check if dependency already exists
    const existingIndex = dependencies.findIndex(dep => dep.name === data.name);
    let updatedDependencies;

    if (existingIndex >= 0) {
      // Update existing dependency
      updatedDependencies = [...dependencies];
      updatedDependencies[existingIndex] = newDependency;
    } else {
      // Add new dependency
      updatedDependencies = [...dependencies, newDependency];
    }

    upsertMutation.mutate(updatedDependencies);
  };

  const removeDependency = (name: string) => {
    const updatedDependencies = dependencies.filter(dep => dep.name !== name);
    upsertMutation.mutate(updatedDependencies);
  };

  const editDependency = (dependency: PipPackage) => {
    reset({
      name: dependency.name,
      version: dependency.version || '',
      source: dependency.source || '',
      username: dependency.username || '',
      password: dependency.password || '',
    });
    setIsAddingDependency(true);
  };

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center p-8 bg-card border-2 border-border rounded-2xl shadow-xl">
          <AlertTriangle className="h-16 w-16 text-destructive mx-auto mb-6" />
          <h2 className="text-2xl font-bold text-foreground mb-4">
            Failed to Load Dependencies
          </h2>
          <p className="text-muted-foreground text-lg">
            Unable to fetch dependencies. Please try again later.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-slide-up">
      {/* Header */}
      <div className="relative p-6 rounded-2xl bg-gradient-to-br from-card via-surface to-card border-2 border-border/60 backdrop-blur-xl overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-primary/5 via-accent/5 to-info/5 animate-pulse"></div>
        <div className="relative z-10 flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold bg-gradient-to-r from-foreground via-primary to-accent bg-clip-text text-transparent">
              Dependencies
            </h1>
            <p className="mt-3 text-lg text-muted-foreground">
              Manage Python packages for the Python Execution Plane
            </p>
          </div>
          <button
            onClick={() => setIsAddingDependency(true)}
            className="inline-flex items-center px-6 py-3 border-2 border-primary/20 text-sm font-semibold rounded-xl shadow-lg text-primary-foreground bg-gradient-to-r from-primary to-primary/90 hover:from-primary/90 hover:to-primary transition-all duration-200 hover:scale-105 hover:shadow-xl"
          >
            <Plus className="h-5 w-5 mr-2" />
            Add Dependency
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
        <div className="group bg-gradient-to-br from-card via-surface to-card border-2 border-border/60 overflow-hidden shadow-lg rounded-2xl hover:shadow-xl transition-all duration-300 hover:-translate-y-1 backdrop-blur-xl">
          <div className="p-6">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="p-3 rounded-2xl bg-gradient-to-br from-primary/20 to-primary/10 ring-2 ring-primary/30">
                  <Package className="h-6 w-6 text-primary" />
                </div>
              </div>
              <div className="ml-5 w-0 flex-1">
                <dt className="text-sm font-semibold text-muted-foreground truncate">
                  Total Dependencies
                </dt>
                <dd className="text-2xl font-bold text-foreground">
                  {isLoading ? '...' : dependencies.length}
                </dd>
              </div>
            </div>
          </div>
        </div>

        <div className="group bg-gradient-to-br from-card via-surface to-card border-2 border-border/60 overflow-hidden shadow-lg rounded-2xl hover:shadow-xl transition-all duration-300 hover:-translate-y-1 backdrop-blur-xl">
          <div className="p-6">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="p-3 rounded-2xl bg-gradient-to-br from-success/20 to-success/10 ring-2 ring-success/30">
                  <CheckCircle className="h-6 w-6 text-success" />
                </div>
              </div>
              <div className="ml-5 w-0 flex-1">
                <dt className="text-sm font-semibold text-muted-foreground truncate">
                  Public Packages
                </dt>
                <dd className="text-2xl font-bold text-foreground">
                  {isLoading ? '...' : dependencies.filter(dep => !dep.source).length}
                </dd>
              </div>
            </div>
          </div>
        </div>

        <div className="group bg-gradient-to-br from-card via-surface to-card border-2 border-border/60 overflow-hidden shadow-lg rounded-2xl hover:shadow-xl transition-all duration-300 hover:-translate-y-1 backdrop-blur-xl">
          <div className="p-6">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="p-3 rounded-2xl bg-gradient-to-br from-info/20 to-info/10 ring-2 ring-info/30">
                  <Info className="h-6 w-6 text-info" />
                </div>
              </div>
              <div className="ml-5 w-0 flex-1">
                <dt className="text-sm font-semibold text-muted-foreground truncate">
                  Private Packages
                </dt>
                <dd className="text-2xl font-bold text-foreground">
                  {isLoading ? '...' : dependencies.filter(dep => dep.source).length}
                </dd>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add/Edit Dependency Form */}
      {isAddingDependency && (
        <div className="bg-gradient-to-br from-card via-surface to-card border-2 border-border/60 shadow-xl rounded-2xl backdrop-blur-xl animate-fade-in">
          <div className="px-6 py-8">
            <h3 className="text-2xl font-bold text-foreground mb-6">
              Add/Update Dependency
            </h3>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                {/* Package Name */}
                <div>
                  <label htmlFor="name" className="block text-sm font-semibold text-muted-foreground mb-2">
                    Package Name *
                  </label>
                  <input
                    type="text"
                    {...register('name')}
                    className="w-full px-4 py-3 bg-input border-2 border-border rounded-xl shadow-sm focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-all duration-200"
                    placeholder="e.g., requests, pandas"
                  />
                  {errors.name && (
                    <p className="mt-2 text-sm text-destructive font-medium">{errors.name.message}</p>
                  )}
                </div>

                {/* Version */}
                <div>
                  <label htmlFor="version" className="block text-sm font-semibold text-muted-foreground mb-2">
                    Version
                  </label>
                  <input
                    type="text"
                    {...register('version')}
                    className="w-full px-4 py-3 bg-input border-2 border-border rounded-xl shadow-sm focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-all duration-200"
                    placeholder="e.g., >=2.25.0, ==1.0.0"
                  />
                  {errors.version && (
                    <p className="mt-2 text-sm text-destructive font-medium">{errors.version.message}</p>
                  )}
                </div>
              </div>

              {/* Private Repository Source */}
              <div>
                <label htmlFor="source" className="block text-sm font-semibold text-muted-foreground mb-2">
                  Private Repository URL (optional)
                </label>
                <input
                  type="text"
                  {...register('source')}
                  className="w-full px-4 py-3 bg-input border-2 border-border rounded-xl shadow-sm focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-all duration-200"
                  placeholder="e.g., https://my.pypi.server/simple"
                />
                {errors.source && (
                  <p className="mt-2 text-sm text-destructive font-medium">{errors.source.message}</p>
                )}
              </div>

              {/* Credentials for Private Repository */}
              {isPrivateRepo && (
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 p-4 bg-secondary/30 border-2 border-accent/20 rounded-xl">
                  <div>
                    <label htmlFor="username" className="block text-sm font-semibold text-muted-foreground mb-2">
                      Username
                    </label>
                    <input
                      type="text"
                      {...register('username')}
                      className="w-full px-4 py-3 bg-input border-2 border-border rounded-xl shadow-sm focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-all duration-200"
                    />
                  </div>

                  <div>
                    <label htmlFor="password" className="block text-sm font-semibold text-muted-foreground mb-2">
                      Password
                    </label>
                    <input
                      type="password"
                      {...register('password')}
                      className="w-full px-4 py-3 bg-input border-2 border-border rounded-xl shadow-sm focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-all duration-200"
                    />
                  </div>
                </div>
              )}

              {/* Form Actions */}
              <div className="flex justify-end space-x-4 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingDependency(false);
                    reset();
                  }}
                  className="px-6 py-3 border-2 border-border rounded-xl shadow-sm text-sm font-semibold text-muted-foreground bg-secondary hover:bg-secondary/80 transition-all duration-200 hover:scale-105"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || upsertMutation.isLoading}
                  className="inline-flex items-center px-6 py-3 border-2 border-transparent shadow-lg text-sm font-semibold rounded-xl text-primary-foreground bg-gradient-to-r from-primary to-primary/90 hover:from-primary/90 hover:to-primary transition-all duration-200 disabled:opacity-50 hover:scale-105"
                >
                  {(isSubmitting || upsertMutation.isLoading) && (
                    <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                  )}
                  Add/Update Package
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dependencies List */}
      <div className="bg-gradient-to-br from-card via-surface to-card border-2 border-border/60 shadow-xl rounded-2xl backdrop-blur-xl">
        <div className="px-6 py-8">
          <h3 className="text-2xl font-bold text-foreground mb-6">
            Current Dependencies ({dependencies.length})
          </h3>

          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <RefreshCw className="h-8 w-8 animate-spin text-primary mr-3" />
              <span className="text-lg text-muted-foreground font-medium">Loading dependencies...</span>
            </div>
          ) : dependencies.length === 0 ? (
            <div className="text-center py-12">
              <Package className="h-16 w-16 text-muted-foreground mx-auto mb-6" />
              <h3 className="text-xl font-bold text-foreground mb-4">No Dependencies</h3>
              <p className="text-muted-foreground mb-8 text-lg">
                Get started by adding your first Python package dependency.
              </p>
              <button
                onClick={() => setIsAddingDependency(true)}
                className="inline-flex items-center px-6 py-3 border-2 border-transparent text-sm font-semibold rounded-xl shadow-lg text-primary-foreground bg-gradient-to-r from-primary to-primary/90 hover:from-primary/90 hover:to-primary transition-all duration-200 hover:scale-105"
              >
                <Plus className="h-5 w-5 mr-2" />
                Add First Dependency
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {dependencies.map((dependency, index) => (
                <div
                  key={`${dependency.name}-${index}`}
                  className="group flex items-center justify-between p-6 border-2 border-border/60 rounded-2xl bg-gradient-to-r from-secondary/20 to-secondary/10 hover:from-secondary/30 hover:to-secondary/20 transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 backdrop-blur-sm"
                >
                  <div className="flex-1">
                    <div className="flex items-center space-x-3 mb-2">
                      <h4 className="text-lg font-bold text-foreground">
                        {dependency.name}
                      </h4>
                      {dependency.version && (
                        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-gradient-to-r from-primary/20 to-primary/10 text-primary border border-primary/30">
                          {dependency.version}
                        </span>
                      )}
                      {dependency.source && (
                        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-gradient-to-r from-info/20 to-info/10 text-info border border-info/30">
                          Private
                        </span>
                      )}
                    </div>
                    {dependency.source && (
                      <p className="text-sm text-muted-foreground font-medium">
                        Source: {dependency.source}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center space-x-3">
                    <button
                      onClick={() => editDependency(dependency)}
                      className="p-2 text-info hover:text-info/80 hover:bg-info/10 rounded-lg transition-all duration-200 hover:scale-110"
                      title="Edit dependency"
                    >
                      <Edit className="h-5 w-5" />
                    </button>
                    <button
                      onClick={() => removeDependency(dependency.name)}
                      disabled={upsertMutation.isLoading}
                      className="p-2 text-destructive hover:text-destructive/80 hover:bg-destructive/10 rounded-lg transition-all duration-200 disabled:opacity-50 hover:scale-110"
                      title="Remove dependency"
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Info Notice */}
      <div className="bg-gradient-to-r from-info/10 via-info/5 to-primary/10 border-2 border-info/30 rounded-2xl p-6 backdrop-blur-sm">
        <div className="flex">
          <div className="flex-shrink-0">
            <Info className="h-6 w-6 text-info" />
          </div>
          <div className="ml-4">
            <h3 className="text-lg font-bold text-foreground mb-3">
              Dependency Management Information
            </h3>
            <div className="text-muted-foreground">
              <ul className="list-disc pl-6 space-y-2 text-sm font-medium">
                <li>Dependencies are installed globally in the Python Execution Plane</li>
                <li>Adding or updating dependencies will trigger a PEP server restart</li>
                <li>Private repositories require authentication credentials</li>
                <li>Version constraints follow pip syntax (e.g., {'>='}1.0.0, ==2.1.0)</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
} 