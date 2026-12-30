import React from 'react';
import { AuthIcon } from '../../components/auth/AuthShell';
import { MAX_APARTMENTS, PLAN_LIST, TOO_MANY_APARTMENTS_TEXT, getPlanByApartmentCount, planSize, roomInPlan } from '../../config/subscriptionPlans';

/*
 * Subscription plan in the sign-up form. The number of apartments decides the plan (and the price), so typing a number
 * moves the choice to the matching plan. `chosen` = the plan id picked on the home page or here, before a number was typed.
 */
export default function PlanPicker({ chosen, apartments, onChoose }) {
    const count = Number(apartments);
    const typed = String(apartments).trim() !== '';
    const valid = typed && Number.isInteger(count) && count >= 1 && count <= MAX_APARTMENTS;
    const plan = count >= 1 ? getPlanByApartmentCount(count) : PLAN_LIST.find((p) => p.id === chosen);
    const moved = valid && chosen && plan.id !== chosen;

    return (
        <div className="flex flex-col gap-gutter-sm">
            <div role="radiogroup" aria-label="מסלול המנוי" className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                {PLAN_LIST.map((p) => {
                    const selected = p === plan;
                    return (
                        <label
                            key={p.id}
                            className={`relative flex sm:flex-col items-center sm:items-start justify-between gap-gutter-xs p-gutter-sm rounded border cursor-pointer transition-colors duration-state-change focus-within:ring-2 focus-within:ring-light-primary/40 ${
                                selected ? 'border-light-primary bg-light-primary-soft text-light-on-primary-soft' : 'border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface hover:border-light-primary'
                            }`}
                        >
                            <input type="radio" name="plan" value={p.id} checked={selected} onChange={() => onChoose(p)} className="sr-only" />
                            <span className="flex flex-col min-w-0">
                                <span className="font-label text-label-lg">{p.name}</span>
                                <span className="font-label text-label-md opacity-80">{planSize(p)}</span>
                            </span>
                            <span className="font-label text-label-md tabular-nums whitespace-nowrap">{p.price} ₪ לחודש</span>
                        </label>
                    );
                })}
            </div>
            <p id="plan-status" role="status" className="flex items-start gap-gutter-xs font-label text-label-md text-light-on-surface-variant empty:hidden">
                {typed && count > MAX_APARTMENTS && TOO_MANY_APARTMENTS_TEXT}
                {valid && (
                    <>
                        <AuthIcon name={moved ? 'sync_alt' : 'info'} className="!text-[16px] shrink-0" />
                        <span>{moved && <>המסלול עודכן ל{plan.name} לפי מספר הדירות. </>}{roomInPlan(count)}</span>
                    </>
                )}
            </p>
        </div>
    );
}
