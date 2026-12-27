import React, { useEffect, useState } from "react";

interface ExerciseRecord {
  id: string;
  exercise: string;
  reps: number;
  duration: number;
  timestamp: string;
}

export default function ExerciseHistory({ token }: { token: string }) {
  const [history, setHistory] = useState<ExerciseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/exercise-history", {
      headers: { token },
    })
      .then((res) => { if (!res.ok) throw new Error("Could not load history"); return res.json(); })
      .then((data) => {
        setHistory(data);
        setLoading(false);
      })
      .catch(() => {
        setError("Could not load history");
        setLoading(false);
      });
  }, [token]);

  if (loading) return <p>Loading...</p>;
  if (error) return <p className="text-red-600">{error}</p>;

  return (
    <div>
      <h2 className="text-xl font-semibold mb-4">Exercise History</h2>
      <ul>
        {history.map((record) => (
          <li key={record.id} className="mb-2 border-b pb-2">
            <strong>{record.exercise}</strong> - Reps: {record.reps}, Duration: {record.duration}s,{" "}
            {new Date(record.timestamp).toLocaleString()}
          </li>
        ))}
      </ul>
    </div>
  );
}

