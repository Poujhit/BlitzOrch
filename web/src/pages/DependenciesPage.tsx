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
        <div className="text-center p-6 bg-card border border-border rounded-lg">
          <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-foreground mb-3">
            Failed to Load Dependencies
          </h2>
          <p className="text-muted-foreground">
            Unable to fetch dependencies. Please try again later.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-card border border-border rounded-lg p-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">Dependencies</h1>
            <p className="mt-1 text-muted-foreground">
              Manage Python packages for the Python Execution Plane
            </p>
          </div>
          <button
            onClick={() => setIsAddingDependency(true)}
            className="inline-flex items-center px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors"
          >
            <Plus className="h-4 w-4 mr-2" />
            Add Dependency
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="bg-card border border-border rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary/10 rounded-lg">
              <Package className="h-5 w-5 text-primary" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-muted-foreground">Total Dependencies</p>
              <p className="text-lg font-semibold text-foreground">
                {isLoading ? '...' : dependencies.length}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-card border border-border rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-success/10 rounded-lg">
              <CheckCircle className="h-5 w-5 text-success" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-muted-foreground">Public Packages</p>
              <p className="text-lg font-semibold text-foreground">
                {isLoading ? '...' : dependencies.filter(dep => !dep.source).length}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-card border border-border rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-info/10 rounded-lg">
              <Info className="h-5 w-5 text-info" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-muted-foreground">Private Packages</p>
              <p className="text-lg font-semibold text-foreground">
                {isLoading ? '...' : dependencies.filter(dep => dep.source).length}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Add/Edit Dependency Form */}
      {isAddingDependency && (
        <div className="bg-card border border-border rounded-lg p-6">
          <h3 className="text-lg font-semibold text-foreground mb-4">
            Add/Update Dependency
          </h3>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Package Name */}
              <div>
                <label htmlFor="name" className="block text-sm font-medium text-muted-foreground mb-1">
                  Package Name *
                </label>
                <input
                  type="text"
                  {...register('name')}
                  className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-colors"
                  placeholder="e.g., requests, pandas"
                />
                {errors.name && (
                  <p className="mt-1 text-sm text-destructive">{errors.name.message}</p>
                )}
              </div>

              {/* Version */}
              <div>
                <label htmlFor="version" className="block text-sm font-medium text-muted-foreground mb-1">
                  Version
                </label>
                <input
                  type="text"
                  {...register('version')}
                  className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-colors"
                  placeholder="e.g., >=2.25.0, ==1.0.0"
                />
                {errors.version && (
                  <p className="mt-1 text-sm text-destructive">{errors.version.message}</p>
                )}
              </div>
            </div>

            {/* Private Repository Source */}
            <div>
              <label htmlFor="source" className="block text-sm font-medium text-muted-foreground mb-1">
                Private Repository URL (optional)
              </label>
              <input
                type="text"
                {...register('source')}
                className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-colors"
                placeholder="e.g., https://my.pypi.server/simple"
              />
              {errors.source && (
                <p className="mt-1 text-sm text-destructive">{errors.source.message}</p>
              )}
            </div>

            {/* Credentials for Private Repository */}
            {isPrivateRepo && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 p-4 bg-secondary/50 border border-border rounded-lg">
                <div>
                  <label htmlFor="username" className="block text-sm font-medium text-muted-foreground mb-1">
                    Username
                  </label>
                  <input
                    type="text"
                    {...register('username')}
                    className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-colors"
                  />
                </div>

                <div>
                  <label htmlFor="password" className="block text-sm font-medium text-muted-foreground mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    {...register('password')}
                    className="w-full px-3 py-2 bg-input border border-border rounded-lg focus:ring-2 focus:ring-ring focus:border-ring text-foreground placeholder:text-muted-foreground transition-colors"
                  />
                </div>
              </div>
            )}

            {/* Form Actions */}
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsAddingDependency(false);
                  reset();
                }}
                className="px-4 py-2 border border-border text-muted-foreground rounded-lg hover:bg-secondary transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || upsertMutation.isLoading}
                className="inline-flex items-center px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50 transition-colors"
              >
                {(isSubmitting || upsertMutation.isLoading) && (
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                )}
                Add/Update Package
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Dependencies List */}
      <div className="bg-card border border-border rounded-lg p-6">
        <h3 className="text-lg font-semibold text-foreground mb-4">
          Current Dependencies ({dependencies.length})
        </h3>

        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <RefreshCw className="h-6 w-6 animate-spin text-primary mr-2" />
            <span className="text-muted-foreground">Loading dependencies...</span>
          </div>
        ) : dependencies.length === 0 ? (
          <div className="text-center py-8">
            <Package className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-foreground mb-2">No Dependencies</h3>
            <p className="text-muted-foreground mb-4">
              Get started by adding your first Python package dependency.
            </p>
            <button
              onClick={() => setIsAddingDependency(true)}
              className="inline-flex items-center px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add First Dependency
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {dependencies.map((dependency, index) => (
              <div
                key={`${dependency.name}-${index}`}
                className="flex items-center justify-between p-4 border border-border rounded-lg hover:bg-secondary/30 transition-colors"
              >
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-1">
                    <h4 className="font-semibold text-foreground">
                      {dependency.name}
                    </h4>
                    {dependency.version && (
                      <span className="inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-primary/10 text-primary border border-primary/20">
                        {dependency.version}
                      </span>
                    )}
                    {dependency.source && (
                      <span className="inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-info/10 text-info border border-info/20">
                        Private
                      </span>
                    )}
                  </div>
                  {dependency.source && (
                    <p className="text-sm text-muted-foreground">
                      Source: {dependency.source}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => editDependency(dependency)}
                    className="p-2 text-info hover:text-info/80 hover:bg-info/10 rounded-lg transition-colors"
                    title="Edit dependency"
                  >
                    <Edit className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => removeDependency(dependency.name)}
                    disabled={upsertMutation.isLoading}
                    className="p-2 text-destructive hover:text-destructive/80 hover:bg-destructive/10 rounded-lg transition-colors disabled:opacity-50"
                    title="Remove dependency"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Info Notice */}
      <div className="bg-info/10 border border-info/30 rounded-lg p-4">
        <div className="flex gap-3">
          <Info className="h-5 w-5 text-info flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="font-semibold text-foreground mb-2">
              Dependency Management Information
            </h3>
            <ul className="text-sm text-muted-foreground space-y-1">
              <li>• Dependencies are installed globally in the Python Execution Plane</li>
              <li>• Adding or updating dependencies will trigger a PEP server restart</li>
              <li>• Private repositories require authentication credentials</li>
              <li>• Version constraints follow pip syntax (e.g., {'>='}1.0.0, ==2.1.0)</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
} 