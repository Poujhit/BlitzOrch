import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { Eye, EyeOff, UserPlus, Workflow, Shield, Zap } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';

const registerSchema = z.object({
  username: z.string().min(3, 'Username must be at least 3 characters'),
  email: z.string().email('Please enter a valid email'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

type RegisterFormData = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const { register: registerUser, isAuthenticated, isLoading } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const location = useLocation();
  const redirectTo = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/chat';

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
  });

  // Redirect if already authenticated
  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  const onSubmit = async (data: RegisterFormData) => {
    try {
      await registerUser(data.username, data.email, data.password);
      toast.success('Registration successful!');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Registration failed');
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-background">
      {/* Left side - Visual/Brand */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-surface-container items-center justify-center border-r border-outline border-dashed">
        {/* Architectural grid background */}
        <div className="absolute inset-0 z-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px]"></div>

        <div className="relative z-10 p-12 max-w-2xl">
          <div className="flex items-center gap-3 mb-8">
            <div className="p-3 bg-surface-container-high border border-outline">
              <Workflow className="w-8 h-8 text-primary" />
            </div>
            <h1 className="text-4xl font-black tracking-tight text-foreground">BlitzOrch</h1>
          </div>
          <h2 className="text-5xl font-bold leading-tight text-on-surface mb-6 font-mono tracking-tight uppercase">
            Start building <br />
            <span className="text-primary">
              the future today
            </span>
          </h2>
          <p className="text-lg text-muted-foreground leading-relaxed mb-12 max-w-lg">
            Join thousands of developers automating complex systems with the ultimate visual workflow orchestration platform.
          </p>

          <div className="grid grid-cols-2 gap-6">
            <div className="p-6 bg-surface-container-high border border-outline">
              <Shield className="w-6 h-6 text-primary mb-4" />
              <h3 className="font-semibold text-on-surface mb-2 font-mono uppercase tracking-wider text-sm">Secure & Reliable</h3>
              <p className="text-sm text-on-surface-variant font-mono text-[11px] uppercase">Mission-critical workloads.</p>
            </div>
            <div className="p-6 bg-surface-container-high border border-outline">
              <Zap className="w-6 h-6 text-primary mb-4" />
              <h3 className="font-semibold text-on-surface mb-2 font-mono uppercase tracking-wider text-sm">Scale Infinitely</h3>
              <p className="text-sm text-on-surface-variant font-mono text-[11px] uppercase">Distributed architecture.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right side - Form */}
      <div className="flex-1 flex flex-col justify-center items-center p-8 sm:p-12 lg:p-24 relative z-10">
        <div className="w-full max-w-[440px] space-y-8">
          <div className="text-center lg:text-left">
            <div className="lg:hidden flex justify-center mb-8">
              <div className="p-3 bg-surface-container-high border border-outline">
                <Workflow className="w-8 h-8 text-primary" />
              </div>
            </div>
            <h2 className="text-3xl font-bold text-on-surface font-mono uppercase tracking-tight">System Enrollment</h2>
            <p className="mt-3 text-base text-on-surface-variant">
              Already credentialed?{' '}
              <Link
                to="/login"
                state={location.state}
                className="font-bold text-primary hover:text-primary/80 transition-colors border-b border-primary/30 hover:border-primary uppercase tracking-wider text-sm"
              >
                Authenticate
              </Link>
            </p>
          </div>

          <form className="mt-10 space-y-5 bg-surface-container p-8 sm:p-10 border border-outline" onSubmit={handleSubmit(onSubmit)}>

            <div>
              <label htmlFor="username" className="block text-xs font-bold text-on-surface mb-2 font-mono uppercase tracking-widest">
                Username
              </label>
              <input
                {...register('username')}
                type="text"
                autoComplete="username"
                className={cn(
                  "block w-full px-4 py-3 bg-surface-container-high border border-outline-variant text-on-surface focus:border-primary outline-none transition-colors sm:text-sm placeholder:text-on-surface-variant/50 font-mono",
                  errors.username && "border-error focus:border-error"
                )}
                placeholder="USERNAME"
              />
              {errors.username && (
                <p className="mt-2 text-xs text-error font-mono uppercase flex items-center gap-1">
                  <span className="inline-block w-1 h-1 bg-error"></span>
                  {errors.username.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="email" className="block text-xs font-bold text-on-surface mb-2 font-mono uppercase tracking-widest">
                Email Address
              </label>
              <input
                {...register('email')}
                type="email"
                autoComplete="email"
                className={cn(
                  "block w-full px-4 py-3 bg-surface-container-high border border-outline-variant text-on-surface focus:border-primary outline-none transition-colors sm:text-sm placeholder:text-on-surface-variant/50 font-mono",
                  errors.email && "border-error focus:border-error"
                )}
                placeholder="USER@HOST"
              />
              {errors.email && (
                <p className="mt-2 text-xs text-error font-mono uppercase flex items-center gap-1">
                  <span className="inline-block w-1 h-1 bg-error"></span>
                  {errors.email.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-bold text-on-surface mb-2 font-mono uppercase tracking-widest">
                Password
              </label>
              <div className="relative">
                <input
                  {...register('password')}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  className={cn(
                    "block w-full px-4 py-3 pr-12 bg-surface-container-high border border-outline-variant text-on-surface focus:border-primary outline-none transition-colors sm:text-sm placeholder:text-on-surface-variant/50 font-mono",
                    errors.password && "border-error focus:border-error"
                  )}
                  placeholder="KEY"
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 pr-4 flex items-center text-on-surface-variant hover:text-primary transition-colors"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? (
                    <EyeOff className="h-5 w-5" />
                  ) : (
                    <Eye className="h-5 w-5" />
                  )}
                </button>
              </div>
              {errors.password && (
                <p className="mt-2 text-xs text-error font-mono uppercase flex items-center gap-1">
                  <span className="inline-block w-1 h-1 bg-error"></span>
                  {errors.password.message}
                </p>
              )}
            </div>

            <div className="pt-4">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full flex justify-center items-center gap-2 py-3 px-4 border border-primary text-sm font-bold uppercase tracking-widest text-primary hover:bg-primary hover:text-primary-foreground focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {isSubmitting ? (
                  <div className="w-4 h-4 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                ) : (
                  <>
                    INITIATE
                    <UserPlus className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>

            <p className="text-[10px] text-center font-mono uppercase text-on-surface-variant mt-4">
              By initiating, you conform to system directives.
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
