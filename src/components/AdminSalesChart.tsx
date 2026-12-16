import React, { useState } from 'react';
import { formatDateString, formatRupiah } from '../data/catalogDefaults';
import { Order } from '../types/commerce';

interface AdminSalesChartProps {
  orders: Order[];
}

interface DailyPoint {
  date: string;
  label: string;
  units: number;
  revenue: number;
}

export const AdminSalesChart: React.FC<AdminSalesChartProps> = ({ orders }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const days: DailyPoint[] = [];
  const today = new Date();
  for (let i = 29; i >= 0; i -= 1) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = formatDateString(d);
    const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    days.push({ date: key, label, units: 0, revenue: 0 });
  }

  const dayMap = new Map<string, DailyPoint>();
  days.forEach((pt) => dayMap.set(pt.date, pt));

  orders.forEach((order) => {
    if (order.status === 'Dikonfirmasi' || order.status === 'Dikirim') {
      const point = dayMap.get(order.orderDate);
      if (point) {
        point.units += order.quantity;
        point.revenue += order.totalPrice;
      }
    }
  });

  const maxUnits = Math.max(5, ...days.map((d) => d.units));
  const activePoint = hoveredIdx !== null ? days[hoveredIdx] : null;

  return (
    <div className="bg-white border border-[#E6DFD0] rounded-2xl p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
        <div>
          <h3 className="font-display text-lg sm:text-xl font-semibold text-[#163B2C]">
            Grafik Penjualan 30 Hari Terakhir
          </h3>
          <p className="text-xs text-[#596D62]">
            Menghitung pesanan berstatus Dikonfirmasi dan Dikirim per tanggal.
          </p>
        </div>
        <div className="text-xs sm:text-sm font-mono text-[#163B2C] tabular-nums min-h-[20px]">
          {activePoint ? (
            <span>
              {activePoint.date} · <strong>{activePoint.units} pcs</strong> ·{' '}
              {formatRupiah(activePoint.revenue)}
            </span>
          ) : (
            <span className="text-[#596D62]">Arahkan/ketuk batang untuk rincian harian</span>
          )}
        </div>
      </div>

      {/* Responsive Bar Chart */}
      <div className="w-full overflow-x-auto pb-2">
        <div className="min-w-[540px] h-48 flex items-end gap-1.5 pt-4 border-b border-[#E6DFD0]">
          {days.map((pt, idx) => {
            const heightPct = Math.round((pt.units / maxUnits) * 100);
            const isHovered = hoveredIdx === idx;
            return (
              <button
                key={pt.date}
                type="button"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(idx)}
                onClick={() => setHoveredIdx(idx)}
                aria-label={`${pt.date}: ${pt.units} pcs`}
                className="flex-1 h-full flex flex-col justify-end items-center group cursor-pointer focus:outline-none"
              >
                <div className="w-full flex items-end justify-center h-full">
                  <div
                    className={`w-full rounded-t transition-colors ${
                      pt.units === 0
                        ? 'bg-[#E6DFD0]/70 min-h-[3px]'
                        : isHovered
                          ? 'bg-[#C59B38]'
                          : 'bg-[#163B2C] group-hover:bg-[#1F4E3B]'
                    }`}
                    style={{ height: pt.units === 0 ? '3px' : `${Math.max(8, heightPct)}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
        <div className="min-w-[540px] flex justify-between text-[11px] font-mono text-[#596D62] mt-2 tabular-nums">
          <span>{days[0]?.label}</span>
          <span>{days[7]?.label}</span>
          <span>{days[14]?.label}</span>
          <span>{days[21]?.label}</span>
          <span>{days[29]?.label} (Hari ini)</span>
        </div>
      </div>
    </div>
  );
};
