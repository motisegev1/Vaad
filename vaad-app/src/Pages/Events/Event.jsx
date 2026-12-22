import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useLanguage } from '../../contexts/LanguageContext';
import { useTranslation } from '../../translations/translations';
import { deleteEvent, listEvents } from '../../Fetch/fetchEvent';
import EventForm from './EventForm';
import styles from './Event.module.css';
import SkeletonLoader from '../../components/ui/SkeletonLoader';
import { Dialog, Button } from '../../components/ui/kit';
import {
    TablePage,
    TableToolbar,
    SegmentedPills,
    TableCard,
    table,
    clickableRow,
    TableEmptyRow,
    usePagination,
    PaginationFooter,
    useLazyList,
    LazyListFooter,
    ToolbarMenu
} from '../../components/ui/TablePage';
import { toast, confirmAction } from '../../components/ui/feedback';
import { sendInvitations } from '../../Fetch/fetchSendInvitations';
import { getEventsWithApprovalCounts, syncAllEventApprovalCounts, getEventApprovalLink } from '../../Fetch/fetchApprovalCounts';
import { getUserData } from '../../utils/getUserData';
import {
    Calendar as CalendarIcon,
    Users as UsersIcon,
    MapPin
} from 'lucide-react';

// Status pills: the three known statuses first, then any other status found in the data (e.g. מבוטל)
const STATUS_PILL_LABELS = { 'מאושר': 'מאושרים', 'ממתין': 'ממתינים', 'הסתיים': 'הסתיימו' };

// EventCard Component for Mobile View (the whole card opens the event dialog)
const EventCard = ({ event, onOpen, getStatusClass }) => {
    return (
        <div {...clickableRow(onOpen, `פתח אירוע ${event.name}`)} className={`${styles.dataCard} cursor-pointer`}>
            <div className={styles.cardHeader}>
                <div className={styles.cardTitle}>
                    <CalendarIcon size={16} className={styles.cardIcon} />
                    <span>{event.name}</span>
                </div>
                <div className={styles.cardHeaderActions}>
                    <span className={`${styles.statusBadge} ${getStatusClass(event.status)}`}>
                        {event.status}
                    </span>
                </div>
            </div>
            <div className={styles.cardBody}>
                <div className={styles.cardInfo}>
                    <CalendarIcon size={14} />
                    <span>{event.date} • {event.time}</span>
                </div>
                <div className={styles.cardInfo}>
                    <MapPin size={14} />
                    <span>{event.location}</span>
                </div>
                <div className={styles.cardInfo}>
                    <UsersIcon size={14} />
                    <span>
                        מאשרים: {event.confirmUsersNumber}
                        {event.actualApprovalCount !== undefined &&
                            event.actualApprovalCount !== event.confirmUsersNumber && (
                                <span className={styles.countMismatch}>
                                    (בפועל: {event.actualApprovalCount})
                                </span>
                            )}
                    </span>
                </div>
                {event.value && (
                    <div className={styles.cardInfo}>
                        <span>💰</span>
                        <span>פרטי אירוע: {event.value}</span>
                    </div>
                )}
                <div className={styles.cardInfo}>
                    <span>👤</span>
                    <span>נוצר על ידי: {event.createdBy}</span>
                </div>
            </div>
        </div>
    );
};

// Record dialog: event details + every per-event action (edit, WhatsApp, invitations, delete)
const EventDialog = ({ event, onClose, onEdit, onDelete, onWhatsAppShare, onSendInvitations, busyAction, getStatusClass }) => {
    const rowBusy = busyAction?.id === event.id ? busyAction.type : null;
    const disabled = !!busyAction;
    const detail = (label, value) => (
        <div className="flex flex-col gap-0.5 min-w-0">
            <span className="font-label text-label-md text-light-on-surface-variant">{label}</span>
            <span className="text-body-md text-light-on-surface break-words">{value || '—'}</span>
        </div>
    );

    return (
        <Dialog
            title={event.name}
            subtitle={`${event.date} • ${event.time}`}
            icon="event"
            onClose={onClose}
            closeDisabled={!!rowBusy}
            size="sm:max-w-lg"
            footer={
                <div className="w-full flex flex-col-reverse sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-gutter-sm">
                    <Button
                        variant="danger"
                        icon="delete"
                        className="w-full sm:w-auto"
                        onClick={() => onDelete(event)}
                        disabled={disabled}
                        loading={rowBusy === 'delete'}
                        loadingText="מוחק..."
                    >
                        מחיקה
                    </Button>
                    <div className="flex flex-col sm:flex-row sm:flex-wrap gap-gutter-sm">
                        <Button variant="outline" icon="share" className="w-full sm:w-auto" onClick={() => onWhatsAppShare(event)} disabled={disabled}>
                            שתף WhatsApp
                        </Button>
                        <Button
                            variant="outline"
                            icon="mail"
                            className="w-full sm:w-auto"
                            onClick={() => onSendInvitations(event)}
                            disabled={disabled}
                            loading={rowBusy === 'invite'}
                            loadingText="שולח הזמנות..."
                        >
                            שלח הזמנות
                        </Button>
                        <Button icon="edit" className="w-full sm:w-auto" onClick={() => onEdit(event)} disabled={disabled}>
                            עריכה
                        </Button>
                    </div>
                </div>
            }
        >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                {detail('סטטוס', (
                    <span className={`${styles.statusBadge} ${getStatusClass(event.status)}`}>{event.status}</span>
                ))}
                {detail('מקום', event.location)}
                {detail('מאשרים', (
                    <>
                        {event.confirmUsersNumber}
                        {event.actualApprovalCount !== undefined &&
                            event.actualApprovalCount !== event.confirmUsersNumber && (
                                <span className={styles.countMismatch}> (בפועל: {event.actualApprovalCount})</span>
                            )}
                    </>
                ))}
                {detail('נוצר על ידי', event.createdBy)}
                <div className="sm:col-span-2">{detail('פרטי אירוע', event.value)}</div>
            </div>
        </Dialog>
    );
};

const Event = () => {
    const location = useLocation();
    const { language } = useLanguage();
    const { t } = useTranslation(language);

    const [events, setEvents] = useState([]);
    const [filteredEvents, setFilteredEvents] = useState([]);
    const [loading, setLoading] = useState(false);
    // Running header / row action: { type: 'refresh' | 'sync' | 'delete' | 'invite', id?, label }
    const [busyAction, setBusyAction] = useState(null);
    const [showForm, setShowForm] = useState(false);
    const [editingEvent, setEditingEvent] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [buildingId, setBuildingId] = useState('');
    // Event whose record dialog is open (looked up in `events`, so refreshed counts show up live)
    const [selectedEventId, setSelectedEventId] = useState(null);

    // Handle navigation from Dashboard
    useEffect(() => {
        const navigationEvent = location.state?.editingEvent;
        const fromDashboard = location.state?.fromDashboard;

        if (navigationEvent && fromDashboard) {

            const openEditForm = () => {
                const eventForEdit = {
                    id: navigationEvent.id,
                    name: navigationEvent.name || '',
                    status: navigationEvent.status || 'ממתין',
                    confirmUsersNumber: navigationEvent.confirmUsersNumber || 0,
                    value: navigationEvent.value || navigationEvent.name || 'ישיבת וועד',
                    date: navigationEvent.date || '',
                    time: navigationEvent.time || '',
                    location: navigationEvent.location || '',
                    createdBy: navigationEvent.createdBy || '',
                    buildingId: navigationEvent.buildingId || buildingId,
                    TopicsDiscussed: navigationEvent.TopicsDiscussed || navigationEvent.topicsDiscussed || '',
                    Decisions: navigationEvent.Decisions || navigationEvent.decisions || '',
                    topicsDiscussed: navigationEvent.topicsDiscussed || navigationEvent.TopicsDiscussed || '',
                    decisions: navigationEvent.decisions || navigationEvent.Decisions || ''
                };

                setEditingEvent(eventForEdit);
                setShowForm(true);
            };

            if (events.length > 0) {
                openEditForm();
            } else {
                const timeoutId = setTimeout(() => {
                    openEditForm();
                }, 1000);

                return () => {
                    clearTimeout(timeoutId);
                };
            }

            window.history.replaceState({}, document.title);
        }
    }, [location.state, events.length, buildingId]);

    // Load buildingId and events on component mount
    useEffect(() => {
        try {
            // Use the getUserData utility which handles both localStorage and sessionStorage
            const user = getUserData();

            if (user?.buildingId) {
                setBuildingId(user.buildingId);
            } else {
            }
        } catch (error) {
        }
    }, []);

    // Add event listener for building changes
    useEffect(() => {
        const handleBuildingChange = () => {
            const userData = getUserData();
            const newBuildingId = userData?.buildingId;

            if (newBuildingId && newBuildingId !== buildingId) {
                setBuildingId(newBuildingId);
                loadEvents(newBuildingId);
            }
        };

        window.addEventListener('buildingChanged', handleBuildingChange);
        window.addEventListener('userDataChanged', handleBuildingChange);

        return () => {
            window.removeEventListener('buildingChanged', handleBuildingChange);
            window.removeEventListener('userDataChanged', handleBuildingChange);
        };
    }, [buildingId]);

    // Load events when buildingId changes
    useEffect(() => {
        if (buildingId) {
            loadEvents(buildingId);
        }
    }, [buildingId]);

    // Filter events based on search term and status pill
    useEffect(() => {
        let filtered = events;

        // Filter by status
        if (statusFilter) {
            filtered = filtered.filter(event => event.status === statusFilter);
        }

        // Filter by search term
        if (searchTerm) {
            filtered = filtered.filter(event =>
                event.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                event.location.toLowerCase().includes(searchTerm.toLowerCase()) ||
                event.createdBy.toLowerCase().includes(searchTerm.toLowerCase()) ||
                event.status.toLowerCase().includes(searchTerm.toLowerCase())
            );
        }

        setFilteredEvents(filtered);
    }, [events, searchTerm, statusFilter]);

    // Status pills (with counts): known statuses first, then any other status present in the data
    const statusOptions = React.useMemo(() => {
        const statuses = Object.keys(STATUS_PILL_LABELS);
        events.forEach(e => {
            if (e.status && !statuses.includes(e.status)) statuses.push(e.status);
        });
        return [
            { value: '', label: 'הכל', count: events.length },
            ...statuses.map(status => ({
                value: status,
                label: STATUS_PILL_LABELS[status] || status,
                count: events.filter(e => e.status === status).length
            }))
        ];
    }, [events]);

    const pager = usePagination(filteredEvents, { initialPageSize: 25, resetKeys: [searchTerm, statusFilter] });
    // Mobile (below md): cards load 50 at a time on scroll instead of paging
    const lazy = useLazyList(filteredEvents, { resetKeys: [searchTerm, statusFilter] });

    const loadEvents = async (buildingIdToUse = buildingId) => {
        if (!buildingIdToUse) {
            return;
        }

        setLoading(true);
        try {
            const eventList = await listEvents(buildingIdToUse);
            setEvents(eventList);
        } catch (error) {
            toast.error('טעינת האירועים נכשלה', error.message);
        } finally {
            setLoading(false);
        }
    };

    const refreshApprovalCounts = async () => {
        if (!buildingId) return;

        setBusyAction({ type: 'refresh', label: 'מרענן מאשרים...' });
        try {
            const result = await getEventsWithApprovalCounts(parseInt(buildingId));

            if (result.success) {
                setEvents(prevEvents =>
                    prevEvents.map(existingEvent => {
                        const updatedEventData = result.events.find(
                            apiEvent => apiEvent.id === existingEvent.id
                        );

                        if (updatedEventData) {
                            return {
                                ...existingEvent,
                                confirmUsersNumber: updatedEventData.actualApprovalCount,
                                actualApprovalCount: updatedEventData.actualApprovalCount,
                                approvalUsers: updatedEventData.approvalUsers
                            };
                        }

                        return existingEvent;
                    })
                );
            }
        } catch (error) {
        } finally {
            setBusyAction(null);
        }
    };


    const handleWhatsAppShare = async (event) => {
        const apiUrl = process.env.REACT_APP_API_URL || 'https://localhost:7204';

        // The public approval page only accepts links signed by the server for this event
        let linkInfo;
        try {
            linkInfo = await getEventApprovalLink(event.id);
        } catch (error) {
            toast.error('יצירת קישור האישור נכשלה', error.message);
            return;
        }

        const approvalLink = `${apiUrl}/api/Approvers/ApproveEventWithPhone?buildingId=${encodeURIComponent(linkInfo.buildingId)}&eventName=${encodeURIComponent(linkInfo.eventName)}&dateTime=${encodeURIComponent(linkInfo.dateTime)}&sig=${encodeURIComponent(linkInfo.sig)}`;

        const message = `🎉 הזמנה לאירוע: ${event.name}

📅 תאריך: ${event.date}
🕐 שעה: ${event.time}
📍 מקום: ${event.location}
${event.value ? `💰 פרטים: ${event.value}` : ''}

סטטוס: ${event.status}
${event.confirmUsersNumber ? `👥 מספר מאשרים: ${event.confirmUsersNumber}` : ''}

✅ לאישור הגעה לחץ כאן:
${approvalLink}

מוזמנים להצטרף!`;

        const encodedMessage = encodeURIComponent(message);

        // Rest of WhatsApp logic remains the same...
        const isMobileDevice = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
            (navigator.maxTouchPoints && navigator.maxTouchPoints > 2 && /MacIntel/.test(navigator.platform));

        if (isMobileDevice) {
            const nativeUrl = `whatsapp://send?text=${encodedMessage}`;
            const webUrl = `https://web.whatsapp.com/send?text=${encodedMessage}`;

            const link = document.createElement('a');
            link.href = nativeUrl;

            try {
                link.click();
                setTimeout(() => {
                    if (document.visibilityState === 'visible') {
                        window.open(webUrl, '_blank', 'noopener,noreferrer');
                    }
                }, 2000);
            } catch (error) {
                window.open(webUrl, '_blank', 'noopener,noreferrer');
            }
        } else {
            const whatsappUrl = `https://web.whatsapp.com/send?text=${encodedMessage}`;
            window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
        }
    };


    const handleSyncApprovalCounts = async () => {
        if (!buildingId) return;

        const ok = await confirmAction({
            tone: 'primary',
            title: 'סנכרון מאשרים',
            message: 'לסנכרן את מספר המאשרים של כל האירועים? הפעולה תעדכן את מסד הנתונים.',
            confirmLabel: 'סנכרן מאשרים',
            icon: 'sync'
        });
        if (ok) {
            setBusyAction({ type: 'sync', label: 'מסנכרן...' });
            try {
                const result = await syncAllEventApprovalCounts(parseInt(buildingId));

                if (result.success) {
                    toast.success('הסנכרון הושלם', `סונכרנו ${result.updatedCount} אירועים מתוך ${result.totalEvents}.`);
                    loadEvents();
                } else {
                    toast.error('סנכרון המאשרים נכשל', result.message);
                }
            } catch (error) {
                toast.error('סנכרון המאשרים נכשל', error.message);
            } finally {
                setBusyAction(null);
            }
        }
    };

    const handleAddEvent = () => {
        setEditingEvent(null);
        setShowForm(true);
    };

    const handleEditEvent = (event) => {
        setSelectedEventId(null);
        setEditingEvent(event);
        setShowForm(true);
    };

    const handleEventSaved = (savedEvent) => {
        if (editingEvent) {
            setEvents(prev => prev.map(e =>
                e.id === savedEvent.id ? savedEvent : e
            ));
        } else {
            loadEvents();
        }
        setShowForm(false);
        setEditingEvent(null);
    };

    const handleFormCancel = () => {
        setShowForm(false);
        setEditingEvent(null);
    };

    const handleDelete = async (event) => {
        const ok = await confirmAction({
            title: 'מחיקת אירוע',
            message: `האירוע "${event.name}" יימחק לצמיתות.`,
            confirmLabel: 'מחק אירוע'
        });
        if (ok) {
            setBusyAction({ type: 'delete', id: event.id, label: 'מוחק...' });
            try {
                await deleteEvent(event.id);
                setSelectedEventId(null);
                toast.success('האירוע נמחק בהצלחה');
                loadEvents();
            } catch (error) {
                toast.error('מחיקת האירוע נכשלה', error.message);
            } finally {
                setBusyAction(null);
            }
        }
    };

    const handleSendInvitations = async (event) => {
        const ok = await confirmAction({
            tone: 'primary',
            title: 'שליחת הזמנות',
            message: `לשלוח הזמנות לאירוע "${event.name}" לכל הדיירים בבניין?`,
            confirmLabel: 'שלח הזמנות',
            icon: 'mail'
        });
        if (ok) {
            setBusyAction({ type: 'invite', id: event.id, label: 'שולח הזמנות...' });
            try {
                const result = await sendInvitations(
                    buildingId,
                    event.name,
                    `${event.date} ${event.time}`
                );

                if (result.success) {
                    toast.success('ההזמנות נשלחו בהצלחה', `נשלחו ${result.sentCount} מתוך ${result.totalCount} מיילים.`);
                } else {
                    toast.error('שליחת ההזמנות נכשלה', result.message);
                }
            } catch (error) {
                toast.error('שליחת ההזמנות נכשלה', error.message);
            } finally {
                setBusyAction(null);
            }
        }
    };

    const getStatusClass = (status) => {
        switch (status) {
            case 'מאושר': return styles.statusConfirmed;
            case 'מבוטל': return styles.statusCancelled;
            case 'הסתיים': return styles.statusCompleted;
            default: return styles.statusPending;
        }
    };

    const isBusy = loading || !!busyAction;
    const selectedEvent = selectedEventId !== null ? events.find(e => e.id === selectedEventId) : null;
    const emptyText = searchTerm || statusFilter ? 'לא נמצאו אירועים התואמים לחיפוש' : 'אין אירועים';


    // Show EventForm if form is active
    if (showForm) {
        return (
            <EventForm
                event={editingEvent}
                onSave={handleEventSaved}
                onCancel={handleFormCancel}
            />
        );
    }

    return (
        <>
            <TablePage>
                <TableToolbar
                    title="אירועים"
                    count={loading ? undefined : events.length}
                    search={{ value: searchTerm, onChange: setSearchTerm, placeholder: 'חיפוש אירועים...' }}
                    filters={
                        <SegmentedPills
                            ariaLabel="סינון לפי סטטוס"
                            options={statusOptions}
                            value={statusFilter}
                            onChange={setStatusFilter}
                        />
                    }
                    actions={
                        <>
                            <Button icon="add" onClick={handleAddEvent} disabled={isBusy}>
                                הוסף אירוע
                            </Button>
                            <ToolbarMenu
                                busy={busyAction?.type === 'refresh' || busyAction?.type === 'sync'}
                                groups={[[
                                    { key: 'refresh', icon: 'refresh', label: 'רענן מספר מאשרים', onSelect: refreshApprovalCounts, disabled: isBusy },
                                    { key: 'sync', icon: 'sync', label: 'סנכרן את כל האישורים', onSelect: handleSyncApprovalCounts, disabled: isBusy }
                                ]]}
                            />
                        </>
                    }
                />

                <TableCard footer={<PaginationFooter {...pager} unit="אירועים" desktopOnly />}>
                    {loading ? (
                        <SkeletonLoader label="טוען אירועים..." variant="table" columns={7} rows={8} bare />
                    ) : (
                        <>
                            {/* Desktop Table View */}
                            <div className="hidden md:block">
                                <table className={table.table}>
                                    <thead className={table.thead}>
                                        <tr>
                                            <th className={table.th}>{t('eventName')}</th>
                                            <th className={table.th}>{t('status')}</th>
                                            <th className={table.th}>{t('dateAndTime')}</th>
                                            <th className={table.th}>{t('eventLocation')}</th>
                                            <th className={table.th}>{t('confirmations')}</th>
                                            <th className={table.th}>{t('eventDetails')}</th>
                                            <th className={table.th}>{t('createdBy')}</th>
                                        </tr>
                                    </thead>
                                    <tbody className={table.tbody}>
                                        {pager.pageItems.length > 0 ? (
                                            pager.pageItems.map((event) => (
                                                <tr
                                                    key={event.id}
                                                    {...clickableRow(() => setSelectedEventId(event.id), `פתח אירוע ${event.name}`)}
                                                    className={table.tr}
                                                >
                                                    <td className={`${table.td} font-semibold`}>{event.name}</td>
                                                    <td className={table.td}>
                                                        <span className={`${styles.statusBadge} ${getStatusClass(event.status)}`}>
                                                            {event.status}
                                                        </span>
                                                    </td>
                                                    <td className={`${table.td} whitespace-nowrap`}>
                                                        <div className="flex flex-col">
                                                            <span>{event.date}</span>
                                                            <span className="text-label-md text-light-on-surface-variant">{event.time}</span>
                                                        </div>
                                                    </td>
                                                    <td className={table.td}>
                                                        <div className="flex items-center gap-gutter-xs">
                                                            <MapPin size={16} className="shrink-0 text-light-on-surface-variant" />
                                                            <span>{event.location}</span>
                                                        </div>
                                                    </td>
                                                    <td className={table.td}>
                                                        <div className="flex items-center gap-gutter-xs whitespace-nowrap">
                                                            <UsersIcon size={16} className="shrink-0 text-light-on-surface-variant" />
                                                            <span className="tabular-nums">{event.confirmUsersNumber}</span>
                                                            {event.actualApprovalCount !== undefined &&
                                                                event.actualApprovalCount !== event.confirmUsersNumber && (
                                                                    <span className={styles.countMismatch}>
                                                                        (בפועל: {event.actualApprovalCount})
                                                                    </span>
                                                                )}
                                                        </div>
                                                    </td>
                                                    <td className={`${table.td} max-w-[16rem] truncate`} title={event.value || undefined}>
                                                        {event.value}
                                                    </td>
                                                    <td className={table.td}>{event.createdBy}</td>
                                                </tr>
                                            ))
                                        ) : (
                                            <TableEmptyRow colSpan={7}>{emptyText}</TableEmptyRow>
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            {/* Mobile Cards View */}
                            <div className="md:hidden p-gutter-md">
                                <div className={styles.cardsGrid}>
                                    {lazy.visibleItems.length > 0 ? (
                                        lazy.visibleItems.map((event) => (
                                            <EventCard
                                                key={event.id}
                                                event={event}
                                                onOpen={() => setSelectedEventId(event.id)}
                                                getStatusClass={getStatusClass}
                                            />
                                        ))
                                    ) : (
                                        <div className={table.empty}>{emptyText}</div>
                                    )}
                                </div>
                                {lazy.visibleItems.length > 0 && <LazyListFooter {...lazy} />}
                            </div>
                        </>
                    )}
                </TableCard>
            </TablePage>

            {selectedEvent && (
                <EventDialog
                    event={selectedEvent}
                    onClose={() => setSelectedEventId(null)}
                    onEdit={handleEditEvent}
                    onDelete={handleDelete}
                    onWhatsAppShare={handleWhatsAppShare}
                    onSendInvitations={handleSendInvitations}
                    busyAction={busyAction}
                    getStatusClass={getStatusClass}
                />
            )}
        </>
    );
};

export default Event;
