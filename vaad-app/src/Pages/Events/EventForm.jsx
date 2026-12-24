import React, { useState, useEffect } from 'react';
import { ArrowLeft, Save, Calendar, MapPin, Users, DollarSign, Plus, X } from 'lucide-react';
import { createEvent, editEvent } from '../../Fetch/fetchEvent';
import styles from './EventForm.module.css';
import DatePicker from '../../components/ui/DatePicker';
import SearchableSelect from '../../components/ui/SearchableSelect';
import Spinner from '../../components/ui/Spinner';
import { toInt, validateFields } from '../../utils/formValidation';

// Parsed topics / decisions -> list of texts. Plain text that happens to parse as JSON (e.g. "123") is kept as typed.
const toTextList = (parsed, raw) => {
    if (!Array.isArray(parsed)) return [String(raw)];
    return parsed.length > 0 ? parsed.map(item => String(item ?? '')) : [''];
};

const EventForm = ({ event, onSave, onCancel }) => {
    const [formData, setFormData] = useState({
        id: '',
        name: '',
        status: 'ממתין',
        confirmUsersNumber: 0,
        value: 'ישיבת וועד', // Default to first option
        date: '',
        time: '',
        location: '',
        createdBy: '',
        buildingId: '',
        TopicsDiscussed: '',
        Decisions: '',
        topicsDiscussed: '',
        decisions: ''
    });

    // State for dynamic fields
    const [topicsDiscussed, setTopicsDiscussed] = useState(['']);
    const [decisions, setDecisions] = useState(['']);
    const [isInitialLoad, setIsInitialLoad] = useState(true);

    const [loading, setLoading] = useState(false);
    const [errors, setErrors] = useState({});

    // Load event data if editing
    useEffect(() => {
        if (event) {
            // Old events may miss fields (null): the form and the save need text in all of them
            setFormData({
                ...event,
                name: event.name || '',
                status: event.status || 'ממתין',
                confirmUsersNumber: event.confirmUsersNumber ?? 0,
                value: event.value || event.name || 'ישיבת וועד',
                date: event.date || '',
                time: event.time || '',
                location: event.location || '',
                createdBy: event.createdBy || ''
            });

            // Parse topics and decisions from strings if they exist
            // Check both capitalized and lowercase versions
            const topicsData = event.TopicsDiscussed || event.topicsDiscussed;
            if (topicsData) {
                try {
                    const topics = JSON.parse(topicsData);
                    setTopicsDiscussed(toTextList(topics, topicsData));
                } catch (error) {
                    setTopicsDiscussed([topicsData]);
                }
            } else {
                setTopicsDiscussed(['']);
            }
            
            const decisionsData = event.Decisions || event.decisions;
            if (decisionsData) {
                try {
                    const decisions = JSON.parse(decisionsData);
                    setDecisions(toTextList(decisions, decisionsData));
                } catch (error) {
                    setDecisions([decisionsData]);
                }
            } else {
                setDecisions(['']);
            }
        } else {
            // Get building ID for new events
            try {
                const storedUser = localStorage.getItem('user');
                const user = storedUser ? JSON.parse(storedUser) : null;
                if (user?.buildingId) {
                    setFormData(prev => ({
                        ...prev,
                        buildingId: user.buildingId
                    }));
                }
            } catch (error) {
            }
        }
        setIsInitialLoad(false);
    }, [event]);

    // Reset topics and decisions when event type changes (but not on initial load)
    useEffect(() => {
        if (!isInitialLoad && formData.name !== 'ישיבת וועד') {
            setTopicsDiscussed(['']);
            setDecisions(['']);
        }
    }, [formData.name, isInitialLoad]);

    const validateForm = () => {
        // Limits and formats as in CreateEventDto on the server
        const { errors: newErrors } = validateFields(formData, {
            date: { label: 'תאריך', type: 'date', validate: v => /^\d{4}-\d{2}-\d{2}$/.test(v) ? null : 'התאריך אינו תקין' },
            time: { label: 'שעה', validate: v => /^\d{2}:\d{2}$/.test(v) ? null : 'השעה אינה תקינה' },
            location: { label: 'מיקום', maxLength: 300 },
            createdBy: { label: 'יוצר האירוע', maxLength: 100 },
            confirmUsersNumber: { label: 'מספר מאשרים', type: 'int', min: 0 }
        });

        // Basic validation
        if (!formData.name || !formData.name.trim()) {
            newErrors.name = 'יש לבחור סוג אירוע';
        }

        if (!formData.date) {
            newErrors.date = 'תאריך חובה';
        }

        if (!formData.time) {
            newErrors.time = 'שעה חובה';
        }

        if (!formData.location.trim()) {
            newErrors.location = 'מיקום חובה';
        }

        if (!formData.createdBy.trim()) {
            newErrors.createdBy = 'יוצר האירוע חובה';
        }

        if (!event?.id && !toInt(formData.buildingId)) {
            newErrors.general = 'לא נמצא מזהה בניין. יש לבחור בניין ולנסות שוב.';
        }

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!validateForm()) {
            return;
        }

        setLoading(true);

        try {
            // Prepare data for submission
            const eventData = {
                name: formData.name.trim(),
                status: formData.status,
                value: String(formData.value).trim().slice(0, 100),
                date: formData.date,
                time: formData.time,
                location: formData.location.trim(),
                createdBy: formData.createdBy.trim(),
                buildingId: toInt(formData.buildingId ?? formData.buildingID) ?? 0, // '' is rejected by the server; not used when editing
                confirmUsersNumber: toInt(formData.confirmUsersNumber) ?? 0,
            };

            // Add topics and decisions as JSON strings if event type is ישיבת וועד
            if (formData.name === 'ישיבת וועד') {
                const filteredTopics = topicsDiscussed.filter(topic => topic.trim());
                const filteredDecisions = decisions.filter(decision => decision.trim());
                
                // Save in both formats to ensure compatibility
                eventData.TopicsDiscussed = JSON.stringify(filteredTopics);
                eventData.Decisions = JSON.stringify(filteredDecisions);
                eventData.topicsDiscussed = JSON.stringify(filteredTopics);
                eventData.decisions = JSON.stringify(filteredDecisions);
            } else {
                eventData.TopicsDiscussed = '';
                eventData.Decisions = '';
                eventData.topicsDiscussed = '';
                eventData.decisions = '';
            }

            let result;

            if (event?.id) {
                result = await editEvent(event.id, eventData);
            } else {
                result = await createEvent(eventData);
            }

            if (onSave) {
                onSave(result);
            } else {
                onCancel();
            }

        } catch (error) {
            setErrors({ general: `אירעה שגיאה בשמירת האירוע: ${error.message}` });
        } finally {
            setLoading(false);
        }
    };

    const handleInputChange = (e) => {
        const { name, value, type } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: type === 'number' ? (value ? Number(value) : 0) : value
        }));

        if (errors[name]) {
            setErrors(prev => ({ ...prev, [name]: '' }));
        }
    };

    // Functions for managing topics
    const addTopic = () => {
        setTopicsDiscussed(prev => [...prev, '']);
    };

    const removeTopic = (index) => {
        if (topicsDiscussed.length > 1) {
            setTopicsDiscussed(prev => prev.filter((_, i) => i !== index));
        }
    };

    const updateTopic = (index, value) => {
        setTopicsDiscussed(prev => prev.map((topic, i) => i === index ? value : topic));
    };

    // Functions for managing decisions
    const addDecision = () => {
        setDecisions(prev => [...prev, '']);
    };

    const removeDecision = (index) => {
        if (decisions.length > 1) {
            setDecisions(prev => prev.filter((_, i) => i !== index));
        }
    };

    const updateDecision = (index, value) => {
        setDecisions(prev => prev.map((decision, i) => i === index ? value : decision));
    };

    return (
        <div className={styles.eventFormContainer}>
            <div className={styles.formHeader}>
                <button className={styles.backButton} onClick={onCancel}>
                    <ArrowLeft size={20} />
                </button>
                <h2>{event ? 'ערוך אירוע' : 'צור אירוע חדש'}</h2>
            </div>

            {errors.general && (
                <div className={styles.errorMessage}>
                    {errors.general}
                </div>
            )}

            <form onSubmit={handleSubmit} className={styles.eventForm}>
                {/* Basic Information Section */}
                <div className={styles.formSection}>
                    <div className={styles.sectionHeader}>
                        <h3>
                            <Calendar size={18} />
                            פרטים בסיסיים
                        </h3>
                        <p>הכנס את הפרטים הבסיסיים של האירוע</p>
                    </div>

                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label htmlFor="name">סוג אירוע *</label>
                            <SearchableSelect
                                id="name"
                                name="name"
                                value={formData.name}
                                onChange={handleInputChange}
                                invalid={!!errors.name}
                                placeholder="בחר סוג אירוע"
                                triggerClassName="min-h-[44px]"
                            >
                                <option value="">בחר סוג אירוע</option>
                                <option value="ישיבת וועד">ישיבת וועד</option>
                                <option value="חגים">חגים</option>
                            </SearchableSelect>
                            {errors.name && <span className={styles.fieldError}>{errors.name}</span>}
                        </div>
                        <div className={styles.formGroup}>
                            <label htmlFor="status">סטטוס</label>
                            <SearchableSelect
                                id="status"
                                name="status"
                                value={formData.status}
                                onChange={handleInputChange}
                                invalid={!!errors.status}
                                triggerClassName="min-h-[44px]"
                            >
                                <option value="ממתין">ממתין</option>
                                <option value="מאושר">מאושר</option>
                                <option value="מבוטל">מבוטל</option>
                                <option value="הסתיים">הסתיים</option>
                            </SearchableSelect>
                        </div>
                    </div>

                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label htmlFor="date">תאריך *</label>
                            <DatePicker
                                id="date"
                                name="date"
                                value={formData.date}
                                onChange={handleInputChange}
                                invalid={!!errors.date}
                                inputClassName="min-h-[44px]"
                            />
                            {errors.date && <span className={styles.fieldError}>{errors.date}</span>}
                        </div>
                        <div className={styles.formGroup}>
                            <label htmlFor="time">שעה *</label>
                            <input
                                type="time"
                                id="time"
                                name="time"
                                value={formData.time}
                                onChange={handleInputChange}
                                className={errors.time ? styles.error : ''}
                            />
                            {errors.time && <span className={styles.fieldError}>{errors.time}</span>}
                        </div>
                    </div>
                </div>

                {/* Details Section */}
                <div className={styles.formSection}>
                    <div className={styles.sectionHeader}>
                        <h3>
                            <MapPin size={18} />
                            פרטים נוספים
                        </h3>
                        <p>הוסף פרטים נוספים על האירוע</p>
                    </div>

                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label htmlFor="location">מיקום *</label>
                            <input
                                type="text"
                                id="location"
                                name="location"
                                value={formData.location}
                                onChange={handleInputChange}
                                className={errors.location ? styles.error : ''}
                                placeholder="מיקום האירוע"
                            />
                            {errors.location && <span className={styles.fieldError}>{errors.location}</span>}
                        </div>

                        <div className={styles.formGroup}>
                            <label htmlFor="confirmUsersNumber">מספר מאשרים</label>
                            <input
                                type="number"
                                id="confirmUsersNumber"
                                name="confirmUsersNumber"
                                value={formData.confirmUsersNumber}
                                onChange={handleInputChange}
                                min="0"
                                className={errors.confirmUsersNumber ? styles.error : ''}
                                placeholder="0"
                            />
                            {errors.confirmUsersNumber && <span className={styles.fieldError}>{errors.confirmUsersNumber}</span>}
                        </div>
                    </div>
                </div>

                {/* Management Section */}
                <div className={styles.formSection}>
                    <div className={styles.sectionHeader}>
                        <h3>
                            <Users size={18} />
                            ניהול האירוע
                        </h3>
                        <p>פרטי ניהול והרשאות</p>
                    </div>

                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label htmlFor="createdBy">נוצר על ידי *</label>
                            <input
                                type="text"
                                id="createdBy"
                                name="createdBy"
                                value={formData.createdBy}
                                onChange={handleInputChange}
                                className={errors.createdBy ? styles.error : ''}
                                placeholder="שם יוצר האירוע"
                            />
                            {errors.createdBy && <span className={styles.fieldError}>{errors.createdBy}</span>}
                        </div>
                        <div className={styles.formGroup}>
                            {/* Empty for spacing */}
                        </div>
                    </div>
                </div>

                {/* Conditional Topics and Decisions Section for ישיבת וועד */}
                {formData.name === 'ישיבת וועד' && (
                    <div className={styles.formSection}>
                        <div className={styles.sectionHeader}>
                            <h3>
                                <Users size={18} />
                                תוכן הישיבה
                            </h3>
                            <p>נושאים והחלטות שנדונו בישיבה</p>
                        </div>

                        {/* Topics Discussed */}
                        <div className={styles.dynamicFieldGroup}>
                            <div className={styles.dynamicFieldHeader}>
                                <label>נושאים שנדונו</label>
                                <button 
                                    type="button" 
                                    className={styles.addButton}
                                    onClick={addTopic}
                                    title="הוסף נושא"
                                >
                                    <Plus size={16} />
                                </button>
                            </div>
                            
                            {topicsDiscussed.map((topic, index) => (
                                <div key={index} className={styles.dynamicFieldRow}>
                                    <input
                                        type="text"
                                        value={topic}
                                        onChange={(e) => updateTopic(index, e.target.value)}
                                        placeholder={`נושא ${index + 1}`}
                                        className={styles.dynamicFieldInput}
                                    />
                                    {topicsDiscussed.length > 1 && (
                                        <button
                                            type="button"
                                            className={styles.removeButton}
                                            onClick={() => removeTopic(index)}
                                            title="הסר נושא"
                                        >
                                            <X size={16} />
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>

                        {/* Decisions */}
                        <div className={styles.dynamicFieldGroup}>
                            <div className={styles.dynamicFieldHeader}>
                                <label>החלטות</label>
                                <button 
                                    type="button" 
                                    className={styles.addButton}
                                    onClick={addDecision}
                                    title="הוסף החלטה"
                                >
                                    <Plus size={16} />
                                </button>
                            </div>
                            
                            {decisions.map((decision, index) => (
                                <div key={index} className={styles.dynamicFieldRow}>
                                    <input
                                        type="text"
                                        value={decision}
                                        onChange={(e) => updateDecision(index, e.target.value)}
                                        placeholder={`החלטה ${index + 1}`}
                                        className={styles.dynamicFieldInput}
                                    />
                                    {decisions.length > 1 && (
                                        <button
                                            type="button"
                                            className={styles.removeButton}
                                            onClick={() => removeDecision(index)}
                                            title="הסר החלטה"
                                        >
                                            <X size={16} />
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Form Actions */}
                <div className={styles.formActions}>
                     <button type="submit" className={styles.saveButton} disabled={loading} aria-busy={loading || undefined} style={loading ? { cursor: 'wait' } : undefined}>
                        {loading ? (
                            <Spinner size="sm" tone="onPrimary" decorative />
                        ) : (
                            <Save size={18} />
                        )}
                        {loading ? (event ? 'שומר שינויים...' : 'יוצר אירוע...') : (event ? 'עדכן אירוע' : 'צור אירוע')}
                    </button>
                    <button type="button" className={styles.cancelButton} onClick={onCancel}>
                        ביטול
                    </button>
                   
                </div>
            </form>
        </div>
    );
};

export default EventForm;