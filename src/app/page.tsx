"use client";

import Link from "next/link";
import RepmarkBrand from "@/components/RepmarkBrand";

export default function Home() {
  return (
    <div className="min-h-screen bg-gray-900 text-white">
      {/* Navigation */}
      <nav className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8 sm:py-6 bg-gray-800">
        <h1><RepmarkBrand className="w-32 sm:w-44"/></h1>
        <div className="flex flex-wrap items-center gap-3 sm:gap-6">
          <Link href="/" className="text-blue-400 hover:text-blue-300 transition-colors">Home</Link>
          <Link href="/about" className="text-gray-300 hover:text-blue-400 transition-colors">About</Link>
          <Link href="/plans" className="text-gray-300 hover:text-blue-400 transition-colors">Plans</Link>
          <Link href="/contact" className="text-gray-300 hover:text-blue-400 transition-colors">Contact</Link>
          <Link href="/signin">
            <button 
              style={{
                backgroundColor: '#2563eb',
                color: 'white',
                padding: '8px 16px',
                borderRadius: '8px',
                border: 'none',
                fontWeight: '500'
              }}
            >
              Sign In
            </button>
          </Link>
        </div>
      </nav>

      {/* Main Content */}
      <div className="max-w-4xl mx-auto px-4 py-10 sm:px-8 sm:py-16">
        {/* Hero Section */}
        <div className="text-center mb-16">
          <h2 className="text-lg text-blue-400 font-medium mb-4">Transform Your Fitness Journey</h2>
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold text-white mb-6">
            Shape Your Body<br />
            <span className="text-blue-400">Be Strong</span>
          </h1>
          <p className="text-xl text-gray-300 mb-8 max-w-3xl mx-auto">
            Personalized AI coaching, smart nutrition guidance, and real-time form feedback. 
            Your complete fitness transformation starts here.
          </p>
        </div>

        {/* Buttons - FORCED DARK STYLING */}
        <div className="flex flex-col sm:flex-row gap-4 justify-center mb-16">
          <Link href="/register">
            <button 
              style={{
                backgroundColor: '#2563eb',
                color: 'white',
                padding: '12px 32px',
                borderRadius: '8px',
                border: 'none',
                fontSize: '18px',
                fontWeight: 'bold',
                cursor: 'pointer'
              }}
            >
              Get Started Free
            </button>
          </Link>
          <Link href="/signin">
            <button 
              style={{
                backgroundColor: '#374151',
                color: 'white',
                padding: '12px 32px',
                borderRadius: '8px',
                border: 'none',
                fontSize: '18px',
                fontWeight: 'bold',
                cursor: 'pointer'
              }}
            >
              Sign In
            </button>
          </Link>
        </div>

        {/* Features */}
        <div className="grid md:grid-cols-3 gap-8">
          <div className="bg-gray-800 p-6 rounded-xl border border-gray-700">
            <div className="text-3xl mb-4">💪</div>
            <h3 className="text-xl font-semibold text-white mb-3">Smart Workouts</h3>
            <p className="text-gray-400">AI-generated plans tailored to your goals and fitness level</p>
          </div>
          
          <div className="bg-gray-800 p-6 rounded-xl border border-gray-700">
            <div className="text-3xl mb-4">🎯</div>
            <h3 className="text-xl font-semibold text-white mb-3">Form Analysis</h3>
            <p className="text-gray-400">Real-time feedback using advanced pose detection</p>
          </div>
          
          <div className="bg-gray-800 p-6 rounded-xl border border-gray-700">
            <div className="text-3xl mb-4">🥗</div>
            <h3 className="text-xl font-semibold text-white mb-3">Nutrition Plans</h3>
            <p className="text-gray-400">Personalized meal plans with macro tracking</p>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="text-center py-8 text-gray-500 text-sm border-t border-gray-800 mt-16">
        © 2025 Repmark. All rights reserved.
      </footer>
    </div>
  );
}
