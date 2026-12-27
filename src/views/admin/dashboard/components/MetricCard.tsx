import { useNavigate } from 'react-router-dom';

interface MetricCardProps {
  title: string;
  value: string | number;
  icon: string;
  trend?: {
    value: string;
    isPositive: boolean;
  };
  color: string;
  to?: string;
}

const COLOR_STYLES: Record<string, string> = {
  teal: 'bg-teal-50 text-teal-600 border border-teal-100',
  sky: 'bg-sky-50 text-sky-600 border border-sky-100',
  amber: 'bg-amber-50 text-amber-600 border border-amber-100',
  emerald: 'bg-emerald-50 text-emerald-600 border border-emerald-100',
};

export default function MetricCard({ title, value, icon, trend, color, to }: MetricCardProps) {
  const navigate = useNavigate();
  const badgeClasses = COLOR_STYLES[color] || color || COLOR_STYLES.teal;

  const handleClick = () => {
    if (to) navigate(to);
  };

  return (
    <div
      onClick={handleClick}
      onKeyDown={(e) => {
        if (to && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          handleClick();
        }
      }}
      role={to ? 'button' : undefined}
      tabIndex={to ? 0 : undefined}
      className={`bg-white rounded-2xl p-3.5 sm:p-5 shadow-2xs border border-gray-200/80 transition-all ${
        to
          ? 'cursor-pointer hover:shadow-md hover:border-sky-200 sm:hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-sky-400 active:scale-[0.99]'
          : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-sm font-medium text-gray-500 truncate">{title}</p>
          <p className="text-2xl sm:text-3xl font-bold text-gray-900 mt-1 leading-none">{value}</p>
          {trend && (
            <div className="flex items-center gap-1 mt-2">
              <i
                className={`${
                  trend.isPositive ? 'ri-arrow-up-line text-emerald-600' : 'ri-arrow-down-line text-rose-600'
                } text-xs`}
              ></i>
              <span
                className={`text-xs font-semibold ${
                  trend.isPositive ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {trend.value}
              </span>
            </div>
          )}
        </div>
        <div className={`w-9 h-9 sm:w-11 sm:h-11 flex items-center justify-center rounded-xl flex-shrink-0 ${badgeClasses}`}>
          <i className={`${icon} text-lg sm:text-xl`}></i>
        </div>
      </div>
    </div>
  );
}
