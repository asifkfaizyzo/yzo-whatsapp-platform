// admin-web/src/pages/SubscriptionPlans/comps/PlanStatsCards.jsx (do not remove this comment)
import React from 'react';
import { Layers, CheckCircle2, UserCheck, ShieldAlert } from 'lucide-react';

export const PlanStatsCards = ({ plans = [] }) => {
  const totalPlans = plans.length;
  const activePlans = plans.filter((p) => p.status === 'ACTIVE').length;
  const customPlans = plans.filter((p) => p.planType === 'CUSTOM').length;
  const totalSubscribers = plans.reduce((acc, p) => acc + (p.activeSubscribers || 0), 0);

  const stats = [
    {
      title: 'Total Plans',
      value: totalPlans,
      icon: Layers,
      color: 'text-blue-600',
      bgColor: 'bg-blue-50',
    },
    {
      title: 'Active Plans',
      value: activePlans,
      icon: CheckCircle2,
      color: 'text-emerald-600',
      bgColor: 'bg-emerald-50',
    },
    {
      title: 'Custom Tenant Plans',
      value: customPlans,
      icon: ShieldAlert,
      color: 'text-purple-600',
      bgColor: 'bg-purple-50',
    },
    {
      title: 'Active Subscribers',
      value: totalSubscribers,
      icon: UserCheck,
      color: 'text-indigo-600',
      bgColor: 'bg-indigo-50',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      {stats.map((stat, idx) => {
        const IconComponent = stat.icon;
        return (
          <div
            key={idx}
            className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm flex items-center justify-between"
          >
            <div>
              <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">
                {stat.title}
              </p>
              <h3 className="text-2xl font-bold text-gray-900 mt-1">{stat.value}</h3>
            </div>
            <div className={`p-3 rounded-lg ${stat.bgColor}`}>
              <IconComponent className={`w-6 h-6 ${stat.color}`} />
            </div>
          </div>
        );
      })}
    </div>
  );
};