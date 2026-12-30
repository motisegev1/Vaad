import { authStorage } from '../../utils/authStorage';
import React, { useState, useEffect, useRef } from 'react';
import {
    getListAnnouncementByBuildingId,
    addAnnouncement,
    updateAnnouncement,
    deleteAnnouncement
} from '../../Fetch/fetchAnnouncement';
import styles from './Announcement.module.css';
import Spinner from '../../components/ui/Spinner';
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
        return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    };

    if (loading && deletingId === null) {
        return (
            <div className={styles.announcementContainer}>
                <div className={styles.header}>
                    <h2 className={styles.title}>הודעות</h2>
                </div>
                <SkeletonLoader label="טוען הודעות..." rows={4} />
            </div>
        );
    }

    return (
        <div className={styles.announcementContainer}>
            <div className={styles.header}>
                <h2 className={styles.title}>הודעות</h2>
                <button
                    className={styles.addButton}
                    onClick={() => setShowAddForm(!showAddForm)}
                >
                    {showAddForm ? 'ביטול' : 'הוסף הודעה'}
                </button>
            </div>

            {error && (
                <div className={styles.error}>
                    {error}
                </div>
            )}

            {showAddForm && (
                <div ref={formRef} className={styles.formContainer}>
                    <h3 className={styles.formTitle}>
                        {editingAnnouncement ? 'עריכה' : 'הוסף הודעה'}
                    </h3>
                    <form onSubmit={handleSubmit} noValidate className={styles.form}>
                        <div className={styles.formGroup}>
                            <label htmlFor="title" className={styles.label}>Title:</label>
                            <input
                                type="text"
                                id="title"
                                name="title"
                                value={formData.title}
                                onChange={handleInputChange}
                                required
                                data-required-message="שדה חובה — יש למלא כותרת"
                                className={styles.input}
                                placeholder="Enter announcement title"
                            />
                        </div>

                        <div className={styles.formGroup}>
                            <label htmlFor="content" className={styles.label}>Content:</label>
                            <textarea
                                id="content"
                                name="content"
                                value={formData.content}
                                onChange={handleInputChange}
                                required
                                data-required-message="שדה חובה — יש למלא תוכן"
                                rows="4"
                                className={styles.textarea}
                                placeholder="Enter announcement content"
                            />
                        </div>

                        <div className={styles.formActions}>
                            <button type="submit" className={`${styles.submitButton} inline-flex items-center justify-center gap-2`} disabled={submitting} aria-busy={submitting || undefined}>
                                {submitting && <Spinner size="sm" tone="onPrimary" decorative />}
                                {submitting ? 'שומר...' : <>{editingAnnouncement ? 'עדכון' : 'הוסף'} Announcement</>}
                            </button>
                            <button type="button" onClick={handleCancel} className={styles.cancelButton}>
                                Cancel
                            </button>
                            {editingAnnouncement && (() => {
                                const editingId = editingAnnouncement.AnnouncementID ?? editingAnnouncement.announcementID;
                                return (
                                    <button
                                        type="button"
                                        onClick={() => handleDelete(editingAnnouncement)}
                                        className={`${styles.deleteButton} inline-flex items-center justify-center gap-1.5`}
                                        disabled={submitting || deletingId !== null}
                                        aria-busy={deletingId === editingId || undefined}
                                    >
                                        {deletingId === editingId && <Spinner size="sm" tone="onError" decorative />}
                                        {deletingId === editingId ? 'מוחק...' : 'מחיקה'}
                                    </button>
                                );
                            })()}
                        </div>
                    </form>
                </div>
            )}

            <div className={styles.announcementsList}>
                {announcements.length === 0 ? (
                    <div className={styles.noAnnouncements}>
                        No announcements found for this building.
                    </div>
                ) : (
                    announcements.map((announcement, index) => {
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
                            <div key={uniqueKey} {...openProps} className={`${styles.announcementCard} ${isOwn ? 'cursor-pointer' : ''}`}>
                                <div className={styles.announcementHeader}>
                                    <h3 className={styles.announcementTitle}>
                                        {announcement.Title || announcement.title || 'Untitled'}
                                    </h3>
                                </div>

                                <div className={styles.announcementContent}>
                                    {announcement.Content || announcement.content || 'אין תוכן'}
                                </div>

                                <div className={styles.announcementFooter}>
                                    <span className={styles.announcementDate}>
                                        Posted: {formatDate(announcement.DatePosted || announcement.datePosted)}
                                    </span>
                                    <span className={styles.announcementAuthor}>
                                        By: {announcement.PostedByUserName || announcement.postedByUserName || `User ${announcement.PostedByUserID || announcement.postedByUserID}`}
                                    </span>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
};

export default Announcement;