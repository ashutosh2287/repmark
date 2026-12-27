import React from "react";

export default function Milestones({ reps }: { reps: number }) {
  const milestones = [10, 50, 100, 200];

  return (
    <div className="flex justify-center space-x-4 mb-4">
      {milestones.map((m) => (
        <div
          key={m}
          className={`px-4 py-1 rounded-full font-semibold ${
            reps >= m ? "bg-green-500 text-white" : "bg-gray-300 text-gray-600"
          }`}
        >
          {m} reps
        </div>
      ))}
    </div>
  );
}
