'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function RegisterPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordStrength, setPasswordStrength] = useState(0); // 0-4 for strength

  // Function to evaluate password strength
  const evaluatePasswordStrength = (pwd: string) => {
    let strength = 0;
    if (pwd.length > 7) strength++; // At least 8 characters
    if (pwd.match(/[a-z]/) && pwd.match(/[A-Z]/)) strength++; // Mixed case
    if (pwd.match(/\d/)) strength++; // Contains number
    if (pwd.match(/[^a-zA-Z0-9]/)) strength++; // Contains special character
    setPasswordStrength(strength);
  };

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newPassword = e.target.value;
    setPassword(newPassword);
    evaluatePasswordStrength(newPassword);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!username.trim() || !password.trim() || !confirmPassword.trim()) {
      setError('Please fill in all fields.');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch('http://localhost:3001/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ username, password }),
      });

      const data = await response.json();

      if (response.ok) { // Check if the response status is in the 200 range (e.g., 201 Created)
        console.log('Registration successful!', data);
        alert(data.message || 'Registration successful! Redirecting to login...'); // Display success message from API
        router.push('/login'); // Redirect to login page after successful registration
      } else {
        // Handle API errors (e.g., username already taken, invalid request body)
        setError(data.error || 'Registration failed. Please try again.');
      }
    } catch (err) {
      console.error('Network or unexpected error during registration:', err);
      setError('A network error occurred. Please check your connection.');
    } finally {
      setIsLoading(false);
    }
  };

  // Helper for password strength bar color
  const getStrengthBarColor = () => {
    switch (passwordStrength) {
      case 0: return 'bg-gray-700'; // No password
      case 1: return 'bg-red-500'; // Very Weak
      case 2: return 'bg-orange-500'; // Weak
      case 3: return 'bg-yellow-500'; // Medium
      case 4: return 'bg-green-500'; // Strong
      default: return 'bg-gray-700';
    }
  };

  const getStrengthBarWidth = () => {
    return `${(passwordStrength / 4) * 100}%`;
  };

  const getStrengthText = () => {
    switch (passwordStrength) {
      case 0: return '';
      case 1: return 'Very Weak';
      case 2: return 'Weak';
      case 3: return 'Medium';
      case 4: return 'Strong';
      default: return '';
    }
  };


  return (
    <main className="min-h-screen bg-black text-white font-sans flex flex-col md:flex-row overflow-hidden relative">

      {/* DESKTOP LEFT COLUMN - Contains Blob and Text */}
      <div className="hidden md:flex w-1/3 items-center justify-center relative overflow-hidden">
        <svg className="absolute w-[150%] h-[150%] blur-3xl opacity-20 animate-slowPulse left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
          <path fill="url(#gradient)" d="M40.4,-56.6C53.5,-49.7,66.4,-39.8,69.1,-27.7C71.8,-15.5,64.2,-1.1,60.7,13.9C57.2,28.9,57.7,44.5,49.3,55.4C41,66.3,23.7,72.6,6.4,68.3C-10.9,63.9,-21.8,49,-34.3,38.2C-46.8,27.5,-60.9,21,-68.6,8.4C-76.3,-4.2,-77.6,-23,-67.9,-35.2C-58.2,-47.3,-37.6,-52.8,-21.1,-58.9C-4.6,-64.9,7.7,-71.5,21.5,-70.7C35.3,-70,50.7,-61.6,40.4,-56.6Z" transform="translate(100 100)" />
          <defs>
            <linearGradient id="gradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ec4899" />
              <stop offset="50%" stopColor="#3b82f6" />
              <stop offset="100%" stopColor="#8b5cf6" />
            </linearGradient>
          </defs>
        </svg>

        <div className="absolute left-0 top-0 w-full h-full flex flex-col justify-center items-start px-16 text-white z-10 space-y-8 pointer-events-none">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight">
            Join the <span className="text-transparent bg-clip-text bg-gradient-to-r from-pink-500 via-blue-500 to-purple-500">community</span>
          </h2>
          <p className="text-zinc-400 max-w-sm text-sm">
            Create your account to unlock instant torrent streaming and more.
          </p>
        </div>
      </div>

      {/* MOBILE-ONLY BLOB BACKGROUND (LEFT/FULL SCREEN) */}
      <div className="absolute inset-0 z-0 overflow-hidden block md:hidden">
        <svg className="absolute w-[150%] h-[150%] blur-3xl opacity-20 animate-slowPulse left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
          <path fill="url(#gradient-mobile-full)" d="M40.4,-56.6C53.5,-49.7,66.4,-39.8,69.1,-27.7C71.8,-15.5,64.2,-1.1,60.7,13.9C57.2,28.9,57.7,44.5,49.3,55.4C41,66.3,23.7,72.6,6.4,68.3C-10.9,63.9,-21.8,49,-34.3,38.2C-46.8,27.5,-60.9,21,-68.6,8.4C-76.3,-4.2,-77.6,-23,-67.9,-35.2C-58.2,-47.3,-37.6,-52.8,-21.1,-58.9C-4.6,-64.9,7.7,-71.5,21.5,-70.7C35.3,-70,50.7,-61.6,40.4,-56.6Z" transform="translate(100 100)" />
          <defs>
            <linearGradient id="gradient-mobile-full" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ec4899" />
              <stop offset="50%" stopColor="#3b82f6" />
              <stop offset="100%" stopColor="#8b5cf6" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* Right Column - Registration Form */}
      <div className="flex-1 flex items-center justify-center w-full md:w-2/3 bg-zinc-950 shadow-lg-inset rounded-lg px-6 py-12 relative z-10">

        {/* NEW MOBILE-ONLY BLOB BACKGROUND (RIGHT COLUMN) */}
        <div className="absolute inset-0 z-0 overflow-hidden block md:hidden">
          <svg className="absolute w-[150%] h-[150%] blur-3xl opacity-20 animate-slowPulse left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
            <path fill="url(#gradient-right)" d="M40.4,-56.6C53.5,-49.7,66.4,-39.8,69.1,-27.7C71.8,-15.5,64.2,-1.1,60.7,13.9C57.2,28.9,57.7,44.5,49.3,55.4C41,66.3,23.7,72.6,6.4,68.3C-10.9,63.9,-21.8,49,-34.3,38.2C-46.8,27.5,-60.9,21,-68.6,8.4C-76.3,-4.2,-77.6,-23,-67.9,-35.2C-58.2,-47.3,-37.6,-52.8,-21.1,-58.9C-4.6,-64.9,7.7,-71.5,21.5,-70.7C35.3,-70,50.7,-61.6,40.4,-56.6Z" transform="translate(100 100)" />
            <defs>
              <linearGradient id="gradient-right" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#ec4899" />
                <stop offset="50%" stopColor="#3b82f6" />
                <stop offset="100%" stopColor="#8b5cf6" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        <div className="w-full max-w-md space-y-6 text-center relative z-10">
          <h1 className="text-3xl md:text-4xl font-semibold">Sign Up</h1>
          <p className="text-gray-400 text-sm">Create your account to start streaming instantly</p>

          <form onSubmit={handleRegister} className="space-y-4">
            {error && (
              <p className="text-red-500 text-sm p-2 bg-red-900/20 rounded-md border border-red-700" role="alert" aria-live="assertive">
                {error}
              </p>
            )}
            <input
              type="text"
              placeholder="Username"
              className="w-full bg-[#111] border border-gray-900 px-4 py-3 text-sm rounded-xl focus:outline-none focus:ring-2 focus:ring-zinc-300 transition-all duration-300"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="username"
            />

            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder="Password"
                className="w-full bg-[#111] border border-gray-900 px-4 py-3 text-sm rounded-xl focus:outline-none focus:ring-2 focus:ring-zinc-300 transition-all duration-300 pr-10"
                value={password}
                onChange={handlePasswordChange}
                required
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-500 hover:text-white"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-6">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
                    </svg>

                ) : (
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-6">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                    </svg>

                )}
              </button>
            </div>

            {/* Password Strength Indicator */}
            {password.length > 0 && (
              <div className="w-full h-2 rounded-full bg-gray-800 relative mt-2">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${getStrengthBarColor()}`}
                  style={{ width: getStrengthBarWidth() }}
                ></div>
                <span className={`absolute top-0 left-0 mt-2 text-xs font-semibold ${getStrengthBarColor().replace('bg-', 'text-')}`}>
                  {getStrengthText()}
                </span>
              </div>
            )}


            <div className="relative mt-6"> {/* Added mt-4 for spacing */}
              <input
                type={showConfirmPassword ? 'text' : 'password'}
                placeholder="Confirm Password"
                className="w-full bg-[#111] border border-gray-900 px-4 py-3 text-sm rounded-xl focus:outline-none focus:ring-2 focus:ring-zinc-300 transition-all duration-300 pr-10"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="absolute inset-y-0 right-0 flex items-center pr-3 text-gray-500 hover:text-white"
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              >
                {showConfirmPassword ? (
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-6">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
                    </svg>

                ) : (
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-6">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                    </svg>

                )}
              </button>
            </div>

            <button
              type="submit"
              className="w-full py-3 mt-2 rounded-xl bg-zinc-900 border border-zinc-700 text-white text-sm font-medium transition disabled:opacity-50
                         hover:border-transparent hover:shadow-[0_0_8px_2px_rgba(255,255,247,0.4)] hover:scale-[1.01] active:scale-[0.98] transition-transform"
              disabled={isLoading}
            >
              {isLoading ? (
                <div className="flex items-center justify-center">
                  <svg
                    className="animate-spin h-5 w-5 text-white"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    ></circle>
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    ></path>
                  </svg>
                  <span className="ml-2">Registering...</span>
                </div>
              ) : (
                'Sign Up'
              )}
            </button>
          </form>

          <div className="text-sm text-gray-400 flex justify-between mt-2">
            <span>Already have an account?</span>
            <button onClick={() => router.push('/login')} className="hover:underline">Log in</button>
          </div>
        </div>
      </div>
    </main>
  );
}