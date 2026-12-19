import React, { useState } from 'react';
import { TableToolbar } from '../../components/ui/TablePage';
import { FormError } from '../../components/Field';
import BuildingPicker, { PickBuildingPrompt, useBuildingSelection } from './BuildingPicker';
import SubscriptionPaymentsList from './SubscriptionPaymentsList';

export default function SubscriptionHistoryPage() {
  const selection = useBuildingSelection();
  const { buildingId } = selection;
  const [loaded, setLoaded] = useState({ buildingId: '', count: null });
  const count = loaded.buildingId === buildingId ? loaded.count : null;

  return (
    <div className="flex flex-col gap-gutter-xl font-body text-light-on-surface" dir="rtl">
      <TableToolbar title="היסטוריית מנויים" count={buildingId ? count : null}>
        <BuildingPicker {...selection} />
      </TableToolbar>

      <FormError>{selection.error}</FormError>

      {buildingId ? (
        <SubscriptionPaymentsList
          buildingId={buildingId}
          onLoaded={(rows) => setLoaded({ buildingId, count: rows.length })}
        />
      ) : (
        <PickBuildingPrompt
          icon="history"
          title="בחר בניין לצפייה בהיסטוריית מנויים"
          text="בחר בניין מהרשימה למעלה כדי לראות את היסטוריית התשלומים והמנויים"
        />
      )}
    </div>
  );
}
