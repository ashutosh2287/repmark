import React from "react";
import { Line } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
} from "chart.js";

// Register Chart.js components
ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

interface ProgressChartProps {
  records: { timestamp: string; reps: number }[];
}

export default function ProgressChart({ records }: ProgressChartProps) {
  const labels = records.map((r) => new Date(r.timestamp).toLocaleDateString());
  const data = {
    labels,
    datasets: [
      {
        label: "Reps over time",
        data: records.map((r) => r.reps),
        fill: false,
        backgroundColor: "rgba(37, 99, 235, 0.5)",
        borderColor: "rgba(37, 99, 235, 1)",
        tension: 0.2,
      },
    ],
  };

  return <Line data={data} />;
}
