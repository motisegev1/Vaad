import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect, useRef } from 'react';
import {
    getListAnnouncementByBuildingId,
    addAnnouncement,
    updateAnnouncement,
    deleteAnnouncement
} from '../../Fetch/fetchAnnouncement';
import { Button, EmptyState, Icon, inputBase } from '../../components/ui/kit';
import { Notice, SettingsCard } from '../Settings/SettingsCard';
import SkeletonLoader from '../../components/ui/SkeletonLoader';
import { clickableRow } from '../../components/ui/TablePage';
import { confirmAction } from '../../components/ui/feedback';
import { toInt, validateFields } from '../../utils/formValidation';

const Announcement = () => {
    const [announcements, setAnnouncements] = useState([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [deletingId, setDeletingId] = useState(null);
    const [error, setError] = useState(null);
    const [showAddForm, setShowAddForm] = useState(false);
    const [editingAnnouncement, setEditingAnnouncement] = useState(null);
    const [currentUserId, setCurrentUserId] = useState(null);
    const [buildingId, setBuildingId] = useState(null);
    const [formData, setFormData] = useState({
        title: '',
        content: ''
    });
    const formRef = useRef(null);

    // Fetch user data and announcements on component mount
    useEffect(() => {
        const storedUser = authStorage.getItem('user');
        if (storedUser) {
            const user = JSON.parse(storedUser);
            const userId = user.userId;
            const userBuildingId = user.buildingId;

            setCurrentUserId(userId);
            setBuildingId(userBuildingId);

            // Fetch announcements after setting the building ID
            fetchAnnouncementsForBuilding(userBuildingId);
        } else {
            setLoading(false);
            setError('פרטי המשתמש לא נמצאו. יש להתחבר מחדש.');
        }
    }, []);

    const fetchAnnouncementsForBuilding = async (buildingIdToFetch) => {
        try {
            setLoading(true);
            const data = await getListAnnouncementByBuildingId(buildingIdToFetch);
            
            // Debug: Log the response to check structure
            
            setAnnouncements(data);
            setError(null);
        } catch (err) {
            setError('טעינת ההודעות נכשלה');
        } finally {
            setLoading(false);
        }
    };

    const fetchAnnouncements = async () => {
        if (buildingId) {
            await fetchAnnouncementsForBuilding(buildingId);
        }
    };

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: value
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const { isValid, firstError } = validateFields(formData, {
            title: { label: 'כותרת', required: true, maxLength: 200 },
            content: { label: 'תוכן ההודעה', required: true, maxLength: 1000 }
        });
        if (!isValid) {
            setError(firstError);
            return;
        }
        if (toInt(currentUserId) === null || (!editingAnnouncement && toInt(buildingId) === null)) {
            setError('פרטי המשתמש או הבניין חסרים. יש להתחבר מחדש.');
            return;
        }
        setError(null);
        setSubmitting(true);
        try {
            if (editingAnnouncement) {
                // Update existing announcement - use UpdateAnnouncementDTO structure
                const announcementId = editingAnnouncement.AnnouncementID ?? editingAnnouncement.announcementID;
                
                if (!announcementId) {
                    setError('ההודעה לא נמצאה. יש לרענן את הדף.');
                    return;
                }

                const updateData = {
                    AnnouncementID: announcementId,
                    PostedByUserID: toInt(currentUserId),
                    Title: formData.title.trim(),
                    Content: formData.content.trim()
                };
                await updateAnnouncement(updateData);
            } else {
                // Add new announcement - use CreateAnnouncementDTO structure
                const newData = {
                    BuildingID: toInt(buildingId),
                    PostedByUserID: toInt(currentUserId),
                    Title: formData.title.trim(),
                    Content: formData.content.trim()
                };
                await addAnnouncement(newData);
            }

            // Reset form and refresh announcements
            setFormData({
                title: '',
                content: ''
            });
            setShowAddForm(false);
            setEditingAnnouncement(null);
            await fetchAnnouncements();

        } catch (err) {
            setError(err.message || 'שמירת ההודעה נכשלה. אנא נסה שוב.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleEdit = (announcement) => {
        setEditingAnnouncement(announcement);
        setFormData({
            title: announcement.Title || announcement.title || '',
            content: announcement.Content || announcement.content || ''
        });
        setShowAddForm(true);
        setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
    };

    const handleDelete = async (announcement) => {
        const announcementId = announcement.AnnouncementID ?? announcement.announcementID;

        if (!announcementId) {
            setError('ההודעה לא נמצאה. יש לרענן את הדף.');
            return;
        }

        if (!(await confirmAction({ title: 'מחיקת הודעה', message: 'ההודעה תימחק לצמיתות ולא תוצג עוד לדיירים.', confirmLabel: 'מחק הודעה' }))) {
            return;
        }

        setDeletingId(announcementId);
        try {
            await deleteAnnouncement(announcementId, currentUserId);
            handleCancel();
            await fetchAnnouncements();
        } catch (err) {
            setError(err.message || 'מחיקת ההודעה נכשלה');
        } finally {
            setDeletingId(null);
        }
    };

    const handleCancel = () => {
        setShowAddForm(false);
        setEditingAnnouncement(null);
        setFormData({
            title: '',
            content: ''
        });
    };

    const formatDate = (dateString) => {
        const date = new Date(dateString);
        return date.toLocaleDateString('he-IL') + ' ' + date.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
    };

    const field = 'flex flex-col gap-gutter-xs';
    const labelClass = 'font-label text-label-lg text-light-on-surface';
    const editingId = editingAnnouncement ? editingAnnouncement.AnnouncementID ?? editingAnnouncement.announcementID : null;
    const isListLoading = loading && deletingId === null;

    return (
        <div className="tw max-w-3xl mx-auto flex flex-col gap-gutter-lg font-body text-light-on-surface">
            <div className="flex items-center justify-between gap-gutter-md">
                <h2 className="font-headline text-headline-md text-light-on-surface">הודעות</h2>
                {!isListLoading && (
                    <Button variant={showAddForm ? 'outline' : 'primary'} icon={showAddForm ? 'close' : 'add'} onClick={() => setShowAddForm(!showAddForm)}>
                        {showAddForm ? 'ביטול' : 'הוסף הודעה'}
                    </Button>
                )}
            </div>

            {isListLoading ? <SkeletonLoader label="טוען הודעות..." rows={4} /> : (
                <>
                    {error && <Notice tone="error">{error}</Notice>}

                    {showAddForm && (
                        <div ref={formRef}>
                            <SettingsCard title={editingAnnouncement ? 'עריכת הודעה' : 'הודעה חדשה'} icon="campaign">
                                <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-gutter-lg">
                                    <div className={field}>
                                        <label htmlFor="title" className={labelClass}>כותרת</label>
                                        <input
                                            type="text"
                                            id="title"
                                            name="title"
                                            value={formData.title}
                                            onChange={handleInputChange}
                                            required
                                            data-required-message="שדה חובה — יש למלא כותרת"
                                            className={inputBase}
                                            placeholder="כותרת ההודעה"
                                        />
                                    </div>

                                    <div className={field}>
                                        <label htmlFor="content" className={labelClass}>תוכן</label>
                                        <textarea
                                            id="content"
                                            name="content"
                                            value={formData.content}
                                            onChange={handleInputChange}
                                            required
                                            data-required-message="שדה חובה — יש למלא תוכן"
                                            rows="4"
                                            className={`${inputBase} resize-y`}
                                            placeholder="תוכן ההודעה"
                                        />
                                    </div>

                                    <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-gutter-sm">
                                        {editingAnnouncement && (
                                            <Button
                                                variant="dangerOutline"
                                                icon="delete"
                                                className="w-full sm:w-auto sm:ml-auto"
                                                onClick={() => handleDelete(editingAnnouncement)}
                                                disabled={submitting || deletingId !== null}
                                                loading={deletingId !== null && deletingId === editingId}
                                                loadingText="מוחק..."
                                            >
                                                מחיקה
                                            </Button>
                                        )}
                                        <Button variant="outline" className="w-full sm:w-auto sm:mr-auto" onClick={handleCancel}>ביטול</Button>
                                        <Button type="submit" icon="check" className="w-full sm:w-auto" loading={submitting} loadingText="שומר...">
                                            {editingAnnouncement ? 'עדכון הודעה' : 'הוספת הודעה'}
                                        </Button>
                                    </div>
                                </form>
                            </SettingsCard>
                        </div>
                    )}

                    {announcements.length === 0 ? (
                        <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest">
                            <EmptyState icon="campaign" text="אין הודעות לבניין זה" />
                        </div>
                    ) : (
                        <ul className="flex flex-col gap-gutter-md">
                            {announcements.map((announcement, index) => {
                                // Ensure we have a unique key - check for both possible property names and handle 0 values
                                const announcementId = announcement.AnnouncementID ?? announcement.announcementID;
                                const uniqueKey = (announcementId !== undefined && announcementId !== null)
                                    ? `announcement-${announcementId}`
                                    : `announcement-index-${index}`;

                                // Own announcements: the whole card opens the edit form (edit + delete live there)
                                const isOwn = (announcement.PostedByUserID ?? announcement.postedByUserID) === currentUserId;
                                const openProps = isOwn
                                    ? clickableRow(() => handleEdit(announcement), `ערוך הודעה ${announcement.Title || announcement.title || ''}`)
                                    : {};

                                return (
                                    <li key={uniqueKey}>
                                        <div {...openProps} className={`p-gutter-lg rounded-lg border border-light-outline-variant bg-light-surface-container-lowest flex flex-col gap-gutter-sm ${isOwn ? 'cursor-pointer hover:bg-light-surface-container-low focus-visible:ring-2 focus-visible:ring-light-primary/40' : ''}`}>
                                            <h3 className="font-title text-title-md text-light-on-surface break-words">
                                                {announcement.Title || announcement.title || 'ללא כותרת'}
                                            </h3>
                                            <p className="font-body text-body-md text-light-on-surface whitespace-pre-line break-words">
                                                {announcement.Content || announcement.content || 'אין תוכן'}
                                            </p>
                                            <div className="pt-gutter-sm border-t border-light-outline-variant flex flex-wrap gap-x-gutter-lg gap-y-gutter-xs font-label text-label-md text-light-on-surface-variant">
                                                <span className="inline-flex items-center gap-gutter-xs">
                                                    <Icon name="schedule" className="text-[16px]" />
                                                    <bdi className="font-mono tabular-nums">{formatDate(announcement.DatePosted || announcement.datePosted)}</bdi>
                                                </span>
                                                <span className="inline-flex items-center gap-gutter-xs">
                                                    <Icon name="person" className="text-[16px]" />
                                                    {announcement.PostedByUserName || announcement.postedByUserName || `משתמש ${announcement.PostedByUserID || announcement.postedByUserID}`}
                                                </span>
                                            </div>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </>
            )}
        </div>
    );
};

export default Announcement;