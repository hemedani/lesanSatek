"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  CONFIDENTIALITY_LABELS,
  DIRECTION_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
} from "@/lib/correspondence-labels";

export interface CorrespondenceStatsData {
  total?: number;
  byStatus?: Record<string, number>;
  byDirection?: Record<string, number>;
  byType?: Record<string, number>;
  byPriority?: Record<string, number>;
  byConfidentiality?: Record<string, number>;
  overdue?: number;
  averageResolutionHours?: number;
}

interface Slice {
  name: string;
  value: number;
  color: string;
}

const PALETTE = ["#663af3", "#38bdf8", "#34d399", "#fbbf24", "#fb7185", "#a78bfa", "#22d3ee", "#f472b6", "#94a3b8"];

function buildSlices(
  data: Record<string, number> | undefined,
  labels: Record<string, string>,
): Slice[] {
  return Object.entries(data ?? {})
    .filter(([, value]) => Number(value) > 0)
    .map(([key, value], index) => ({
      name: labels[key] ?? key,
      value: Number(value),
      color: PALETTE[index % PALETTE.length],
    }));
}

const tooltipStyle = {
  background: "rgba(47, 52, 62, 0.95)",
  border: "1px solid rgba(186, 215, 247, 0.15)",
  borderRadius: "8px",
  fontSize: "12px",
};

function ChartCard({
  title,
  empty,
  children,
}: {
  title: string;
  empty: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card variant="glass" className="overflow-hidden">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-fog">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {empty ? <p className="py-10 text-center text-body-sm text-fog/50">داده‌ای موجود نیست</p> : children}
      </CardContent>
    </Card>
  );
}

export function CorrespondenceStatsCharts({ stats }: { stats: CorrespondenceStatsData }) {
  const statusSlices = buildSlices(stats.byStatus, STATUS_LABELS);
  const typeSlices = buildSlices(stats.byType, TYPE_LABELS);
  const prioritySlices = buildSlices(stats.byPriority, PRIORITY_LABELS);
  const directionSlices = buildSlices(stats.byDirection, DIRECTION_LABELS);
  const confidentialitySlices = buildSlices(stats.byConfidentiality, CONFIDENTIALITY_LABELS);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard title="توزیع وضعیت" empty={statusSlices.length === 0}>
        <div dir="ltr">
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie data={statusSlices} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2}>
                {statusSlices.map((slice) => (
                  <Cell key={slice.name} fill={slice.color} />
                ))}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: "11px", paddingTop: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>

      <ChartCard title="توزیع اولویت" empty={prioritySlices.length === 0}>
        <div dir="ltr">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={prioritySlices} margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(186, 215, 247, 0.08)" />
              <XAxis dataKey="name" tick={{ fill: "#81899b", fontSize: 11 }} />
              <YAxis orientation="right" allowDecimals={false} tick={{ fill: "#81899b", fontSize: 11 }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                {prioritySlices.map((slice) => (
                  <Cell key={slice.name} fill={slice.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>

      <ChartCard title="توزیع نوع" empty={typeSlices.length === 0}>
        <div dir="ltr">
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={typeSlices} margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(186, 215, 247, 0.08)" />
              <XAxis dataKey="name" tick={{ fill: "#81899b", fontSize: 11 }} />
              <YAxis orientation="right" allowDecimals={false} tick={{ fill: "#81899b", fontSize: 11 }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                {typeSlices.map((slice) => (
                  <Cell key={slice.name} fill={slice.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>

      <ChartCard title="جهت و محرمانگی" empty={directionSlices.length === 0 && confidentialitySlices.length === 0}>
        <div dir="ltr" className="space-y-4">
          {directionSlices.length > 0 && (
            <ResponsiveContainer width="100%" height={140}>
              <PieChart>
                <Pie data={directionSlices} dataKey="value" nameKey="name" outerRadius={60}>
                  {directionSlices.map((slice) => (
                    <Cell key={slice.name} fill={slice.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
              </PieChart>
            </ResponsiveContainer>
          )}
          {confidentialitySlices.length > 0 && (
            <ResponsiveContainer width="100%" height={140}>
              <PieChart>
                <Pie data={confidentialitySlices} dataKey="value" nameKey="name" outerRadius={60}>
                  {confidentialitySlices.map((slice) => (
                    <Cell key={slice.name} fill={slice.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </ChartCard>
    </div>
  );
}
