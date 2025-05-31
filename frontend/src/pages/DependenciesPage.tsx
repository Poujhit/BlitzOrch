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
  Info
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
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <AlertTriangle className="h-12 w-12 text-red-600 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-gray-900 mb-2">
            Failed to Load Dependencies
          </h2>
          <p className="text-gray-600">
            Unable to fetch dependencies. Please try again later.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Dependencies</h1>
          <p className="mt-2 text-gray-600">
            Manage Python packages for the Python Execution Plane
          </p>
        </div>
        <button
          onClick={() => setIsAddingDependency(true)}
          className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-primary hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary"
        >
          <Plus className="h-4 w-4 mr-2" />
          Add Dependency
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
        <div className="bg-white overflow-hidden shadow rounded-lg">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <Package className="h-6 w-6 text-gray-400" />
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">
                    Total Dependencies
                  </dt>
                  <dd className="text-lg font-medium text-gray-900">
                    {isLoading ? '...' : dependencies.length}
                  </dd>
                </dl>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow rounded-lg">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <CheckCircle className="h-6 w-6 text-green-400" />
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">
                    Public Packages
                  </dt>
                  <dd className="text-lg font-medium text-gray-900">
                    {isLoading ? '...' : dependencies.filter(dep => !dep.source).length}
                  </dd>
                </dl>
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white overflow-hidden shadow rounded-lg">
          <div className="p-5">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <Info className="h-6 w-6 text-blue-400" />
              </div>
              <div className="ml-5 w-0 flex-1">
                <dl>
                  <dt className="text-sm font-medium text-gray-500 truncate">
                    Private Packages
                  </dt>
                  <dd className="text-lg font-medium text-gray-900">
                    {isLoading ? '...' : dependencies.filter(dep => dep.source).length}
                  </dd>
                </dl>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add/Edit Dependency Form */}
      {isAddingDependency && (
        <div className="bg-white shadow rounded-lg">
          <div className="px-4 py-5 sm:p-6">
            <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4">
              Add/Update Dependency
            </h3>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Package Name */}
                <div>
                  <label htmlFor="name" className="block text-sm font-medium text-gray-700">
                    Package Name *
                  </label>
                  <input
                    type="text"
                    {...register('name')}
                    className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-primary focus:border-primary sm:text-sm"
                    placeholder="e.g., requests, pandas"
                  />
                  {errors.name && (
                    <p className="mt-1 text-sm text-red-600">{errors.name.message}</p>
                  )}
                </div>

                {/* Version */}
                <div>
                  <label htmlFor="version" className="block text-sm font-medium text-gray-700">
                    Version
                  </label>
                  <input
                    type="text"
                    {...register('version')}
                    className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-primary focus:border-primary sm:text-sm"
                    placeholder="e.g., >=2.25.0, ==1.0.0"
                  />
                  {errors.version && (
                    <p className="mt-1 text-sm text-red-600">{errors.version.message}</p>
                  )}
                </div>
              </div>

              {/* Private Repository Source */}
              <div>
                <label htmlFor="source" className="block text-sm font-medium text-gray-700">
                  Private Repository URL (optional)
                </label>
                <input
                  type="text"
                  {...register('source')}
                  className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-primary focus:border-primary sm:text-sm"
                  placeholder="e.g., https://my.pypi.server/simple"
                />
                {errors.source && (
                  <p className="mt-1 text-sm text-red-600">{errors.source.message}</p>
                )}
              </div>

              {/* Credentials for Private Repository */}
              {isPrivateRepo && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="username" className="block text-sm font-medium text-gray-700">
                      Username
                    </label>
                    <input
                      type="text"
                      {...register('username')}
                      className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-primary focus:border-primary sm:text-sm"
                    />
                  </div>

                  <div>
                    <label htmlFor="password" className="block text-sm font-medium text-gray-700">
                      Password
                    </label>
                    <input
                      type="password"
                      {...register('password')}
                      className="mt-1 block w-full border-gray-300 rounded-md shadow-sm focus:ring-primary focus:border-primary sm:text-sm"
                    />
                  </div>
                </div>
              )}

              {/* Form Actions */}
              <div className="flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingDependency(false);
                    reset();
                  }}
                  className="bg-white py-2 px-4 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || upsertMutation.isLoading}
                  className="inline-flex justify-center py-2 px-4 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-primary hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary disabled:opacity-50"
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
      <div className="bg-white shadow rounded-lg">
        <div className="px-4 py-5 sm:p-6">
          <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4">
            Current Dependencies ({dependencies.length})
          </h3>

          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <RefreshCw className="h-6 w-6 animate-spin text-gray-400 mr-2" />
              <span className="text-gray-500">Loading dependencies...</span>
            </div>
          ) : dependencies.length === 0 ? (
            <div className="text-center py-8">
              <Package className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">No Dependencies</h3>
              <p className="text-gray-500 mb-4">
                Get started by adding your first Python package dependency.
              </p>
              <button
                onClick={() => setIsAddingDependency(true)}
                className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-primary hover:bg-primary/90"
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
                  className="flex items-center justify-between p-4 border border-gray-200 rounded-lg hover:bg-gray-50"
                >
                  <div className="flex-1">
                    <div className="flex items-center space-x-2">
                      <h4 className="text-sm font-medium text-gray-900">
                        {dependency.name}
                      </h4>
                      {dependency.version && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800">
                          {dependency.version}
                        </span>
                      )}
                      {dependency.source && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                          Private
                        </span>
                      )}
                    </div>
                    {dependency.source && (
                      <p className="text-xs text-gray-500 mt-1">
                        Source: {dependency.source}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => editDependency(dependency)}
                      className="text-blue-600 hover:text-blue-800 text-sm font-medium"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => removeDependency(dependency.name)}
                      disabled={upsertMutation.isLoading}
                      className="text-red-600 hover:text-red-800 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Info Notice */}
      <div className="bg-blue-50 border border-blue-200 rounded-md p-4">
        <div className="flex">
          <div className="flex-shrink-0">
            <Info className="h-5 w-5 text-blue-400" />
          </div>
          <div className="ml-3">
            <h3 className="text-sm font-medium text-blue-800">
              Dependency Management Information
            </h3>
            <div className="mt-2 text-sm text-blue-700">
              <ul className="list-disc pl-5 space-y-1">
                <li>Dependencies are installed globally in the Python Execution Plane</li>
                <li>Adding or updating dependencies will trigger a PEP server restart</li>
                <li>Private repositories require authentication credentials</li>
                <li>Version constraints follow pip syntax (e.g., {'>'}=1.0.0, ==2.1.0)</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
} 