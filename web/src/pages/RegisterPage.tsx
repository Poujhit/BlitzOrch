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
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-black/5 items-center justify-center">
        {/* Background gradients */}
        <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-tr from-primary/20 via-background to-background" />
        <div className="absolute top-[10%] -right-[10%] w-[70%] h-[70%] rounded-full bg-primary/20 blur-[120px]" />
        <div className="absolute -bottom-[10%] -left-[10%] w-[60%] h-[60%] rounded-full bg-indigo-500/20 blur-[100px]" />

        <div className="relative z-10 p-12 max-w-2xl">
          <div className="flex items-center gap-3 mb-8">
            <div className="p-3 bg-primary/10 rounded-2xl border border-primary/20 shadow-sm backdrop-blur-md">
              <Workflow className="w-8 h-8 text-primary" />
            </div>
            <h1 className="text-4xl font-black tracking-tight text-foreground">BlitzOrch</h1>
          </div>
          <h2 className="text-5xl font-bold leading-tight text-foreground mb-6">
            Start building <br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-indigo-400">
              the future today
            </span>
          </h2>
          <p className="text-lg text-muted-foreground leading-relaxed mb-12 max-w-lg">
            Join thousands of developers automating complex systems with the ultimate visual workflow orchestration platform.
          </p>

          <div className="grid grid-cols-2 gap-6">
            <div className="p-6 rounded-2xl bg-surface/40 border border-border/30 backdrop-blur-md shadow-sm">
              <Shield className="w-6 h-6 text-emerald-500 mb-4" />
              <h3 className="font-semibold text-foreground mb-2">Secure & Reliable</h3>
              <p className="text-sm text-muted-foreground">Built to handle mission-critical workloads reliably.</p>
            </div>
            <div className="p-6 rounded-2xl bg-surface/40 border border-border/30 backdrop-blur-md shadow-sm">
              <Zap className="w-6 h-6 text-yellow-500 mb-4" />
              <h3 className="font-semibold text-foreground mb-2">Scale Infinitely</h3>
              <p className="text-sm text-muted-foreground">Distributed architecture grows with your needs.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right side - Form */}
      <div className="flex-1 flex flex-col justify-center items-center p-8 sm:p-12 lg:p-24 relative z-10">
        <div className="w-full max-w-[440px] space-y-8">
          <div className="text-center lg:text-left">
            <div className="lg:hidden flex justify-center mb-8">
              <div className="p-3 bg-primary/10 rounded-2xl border border-primary/20 shadow-sm">
                <Workflow className="w-8 h-8 text-primary" />
              </div>
            </div>
            <h2 className="text-3xl font-bold text-foreground tracking-tight">Create an account</h2>
            <p className="mt-3 text-base text-muted-foreground">
              Already have an account?{' '}
              <Link
                to="/login"
                state={location.state}
                className="font-semibold text-primary hover:text-primary/80 transition-colors"
              >
                Sign in instead
              </Link>
            </p>
          </div>

          <form className="mt-10 space-y-5 bg-card p-8 sm:p-10 rounded-3xl shadow-lg border border-border/50" onSubmit={handleSubmit(onSubmit)}>

            <div>
              <label htmlFor="username" className="block text-sm font-medium text-foreground mb-2">
                Username
              </label>
              <input
                {...register('username')}
                type="text"
                autoComplete="username"
                className={cn(
                  "block w-full px-4 py-3.5 bg-input border-transparent rounded-xl text-foreground focus:ring-2 focus:ring-primary focus:border-transparent transition-all shadow-sm sm:text-sm placeholder:text-muted-foreground/50",
                  errors.username && "ring-2 ring-destructive focus:ring-destructive"
                )}
                placeholder="Choose a username"
              />
              {errors.username && (
                <p className="mt-2 text-sm text-destructive flex items-center gap-1">
                  <span className="inline-block w-1 h-1 rounded-full bg-destructive"></span>
                  {errors.username.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-foreground mb-2">
                Email Address
              </label>
              <input
                {...register('email')}
                type="email"
                autoComplete="email"
                className={cn(
                  "block w-full px-4 py-3.5 bg-input border-transparent rounded-xl text-foreground focus:ring-2 focus:ring-primary focus:border-transparent transition-all shadow-sm sm:text-sm placeholder:text-muted-foreground/50",
                  errors.email && "ring-2 ring-destructive focus:ring-destructive"
                )}
                placeholder="you@company.com"
              />
              {errors.email && (
                <p className="mt-2 text-sm text-destructive flex items-center gap-1">
                  <span className="inline-block w-1 h-1 rounded-full bg-destructive"></span>
                  {errors.email.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-foreground mb-2">
                Password
              </label>
              <div className="relative">
                <input
                  {...register('password')}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  className={cn(
                    "block w-full px-4 py-3.5 pr-12 bg-input border-transparent rounded-xl text-foreground focus:ring-2 focus:ring-primary focus:border-transparent transition-all shadow-sm sm:text-sm placeholder:text-muted-foreground/50",
                    errors.password && "ring-2 ring-destructive focus:ring-destructive"
                  )}
                  placeholder="Create a strong password"
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 pr-4 flex items-center text-muted-foreground hover:text-foreground transition-colors"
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
                <p className="mt-2 text-sm text-destructive flex items-center gap-1">
                  <span className="inline-block w-1 h-1 rounded-full bg-destructive"></span>
                  {errors.password.message}
                </p>
              )}
            </div>

            <div className="pt-4">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full flex justify-center items-center gap-2 py-3.5 px-4 border border-transparent rounded-xl shadow-lg text-sm font-semibold text-primary-foreground bg-primary hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary disabled:opacity-50 disabled:cursor-not-allowed transition-all transform active:scale-[0.98]"
              >
                {isSubmitting ? (
                  <div className="w-5 h-5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                ) : (
                  <>
                    Create Account
                    <UserPlus className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>

            <p className="text-xs text-center text-muted-foreground mt-4">
              By registering, you agree to our Terms of Service and Privacy Policy.
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
