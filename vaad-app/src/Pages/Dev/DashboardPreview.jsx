import React, { useState } from 'react';
import DashboardView from '../Home/DashboardView';

const parseDate = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

const apt = (n, name, phone, months, monthly = 600) => ({
  id: `apartment-${n}`,
  apartmentNumber: n,
  users: [{ id: n, name, phone }],
  monthsUnpaidCount: months,
  unpaidMonths: [],
  vaadMonthly: monthly,
  totalDebt: months * monthly,
});

/** Development-only page (route /#/dev/dashboard): the dashboard view with sample data. */
export default function DashboardPreview() {
  const [whatsOpen, setWhatsOpen] = useState(false);
  const log = (name) => () => console.log('action', name);
  return (
    <div className="tw min-h-screen bg-light-surface p-gutter-lg lg:p-page-margin dark:bg-dark-surface">
      <DashboardView
        isLoading={false}
        activeSince={new Date(2025, 0, 1)}
        subtitleParts={['בנק אוצר החייל', 'חשבון ועד פעיל', '81 דיירים רשומים']}
        bankBalance={99269}
        income={21800}
        expenses={40393}
        net={-18593}
        paymentsCount={75}
        expensesCount={3}
        unpaidApartments={[
          apt(1, 'לינוי לוי', '054-2015771', 3),
          apt(2, 'שיר אזרזר', '054-9892020', 2),
          apt(3, 'פינחס מיופה כח', '054-2014808', 3),
          apt(4, 'לימור ויניב גורי', '050-6709667', 1),
          apt(5, 'סימה פיטי', '054-5246649', 1),
          apt(6, 'ויוי גרוס', '054-6766688', 1),
        ]}
        tasks={[
          { tasksID: 1, description: 'בדיקת משאבת מים ראשית', status: 'פתוח', priority: 'דחוף', taskUser: 'אלי יוסף', date: '2026-12-14' },
          { tasksID: 2, description: 'חידוש ביטוח מעליות שנתי', status: 'בטיפול', date: '2026-12-18' },
          { tasksID: 3, description: 'החלפת נורות בחניון מינוס 2', status: 'פתוח', date: '2026-12-22' },
          { tasksID: 4, description: 'משימה שהושלמה', status: 'הושלם', date: '2026-12-01' },
        ]}
        events={[
          { id: 1, name: 'אסיפת דיירים שנתית', location: 'לובי הבניין', time: '19:30', date: '2026-12-15' },
          { id: 2, name: 'ביקורת כיבוי אש חצי-שנתית', location: 'כל הקומות', time: '09:00', date: '2026-12-20' },
        ]}
        parseDate={parseDate}
        actions={{
          onEditBuilding: log('editBuilding'),
          onOpenBank: log('openBank'),
          onNewTask: log('newTask'),
          onOpenTasks: log('openTasks'),
          onOpenEvents: log('openEvents'),
          onOpenPayments: log('openPayments'),
          onRecordPayment: log('recordPayment'),
          onApartmentClick: log('apartmentClick'),
          onTaskClick: log('taskClick'),
          onEventClick: log('eventClick'),
        }}
        whatsapp={{
          open: whatsOpen,
          onToggle: () => setWhatsOpen((o) => !o),
          onSendSummary: () => setWhatsOpen(false),
          onSendWithPhones: () => setWhatsOpen(false),
        }}
      />
    </div>
  );
}
