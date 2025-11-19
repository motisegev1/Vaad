import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Search, Filter, Calendar, RotateCcw, X, MessageSquare } from 'lucide-react';
import {
  getConsumptionsByBuildingId,
  deleteConsumption,
  updateConsumption,
  formatAmount
} from '../../Fetch/fetchElectricVehicleConsumption';
import { sendWhatsAppMessage } from '../../utils/whatsappUtils';
import styles from './ElectricVehicleList.module.css';

// Action Menu Modal Component
const ActionMenu = ({ consumption, onEdit, onDelete, onWhatsAppShare, loading }) => {
  const [isOpen, setIsOpen] = useState(false);

  const actions = [
    {
      label: '📱 שלח WhatsApp',
      onClick: () => onWhatsAppShare(consumption),
      disabled: loading
    },
    {
      label: '✏️ ערוך',
      onClick: () => onEdit(consumption),
      disabled: loading
    },
    {
      label: '🗑️ מחק',
      onClick: () => onDelete(consumption.id),
      disabled: loading,
      isDanger: true
    }
  ];

  const handleActionClick = (action) => {
    if (!action.disabled) {
      action.onClick();
      setIsOpen(false);
    }
  };

  return (
    <>
      <button
        className={`${styles.actionMenuTrigger} ${loading ? styles.disabled : ''}`}
        onClick={() => setIsOpen(true)}
        disabled={loading}
        aria-label="פתח תפריט פעולות"
      >
        <span>⋯</span>
      </button>

      {isOpen && createPortal(
        <div className={styles.modalOverlay} onClick={() => setIsOpen(false)}>
          <div className={styles.actionMenuModal} onClick={(e) => e.stopPropagation()}>
            <div className={styles.actionMenuHeader}>
              <h3>פעולות</h3>
              <button
                className={styles.closeButton}
                onClick={() => setIsOpen(false)}
                aria-label="סגור"
              >
                ✕
              </button>
            </div>
            <div className={styles.actionMenuContent}>
              {actions.map((action, index) => (
                <button
                  key={index}
                  className={`${styles.actionMenuItem} ${action.isDanger ? styles.dangerAction : ''} ${action.disabled ? styles.disabled : ''}`}
                  onClick={() => handleActionClick(action)}
                  disabled={action.disabled}
                >
                  {action.label}
                </button>
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

const ElectricVehicleList = () => {
  const navigate = useNavigate();
  const [consumptions, setConsumptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMonth, setFilterMonth] = useState('');
  const [filterYear, setFilterYear] = useState(new Date().getFullYear());
  const [showOnlyUnpaid, setShowOnlyUnpaid] = useState(false);
  const [buildingId, setBuildingId] = useState(null);
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    // Get buildingId from localStorage
    const user = JSON.parse(localStorage.getItem('user'));
    if (user && user.buildingId) {
      setBuildingId(user.buildingId);
    }
  }, []);

  useEffect(() => {
    if (buildingId) {
      fetchConsumptions();
    }
  }, [buildingId]);

  const fetchConsumptions = async () => {
    if (!buildingId) {
      setError('לא נמצא מזהה בניין');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await getConsumptionsByBuildingId(buildingId);
      setConsumptions(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('האם אתה בטוח שברצונך למחוק רשומה זו?')) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await deleteConsumption(id);
      await fetchConsumptions();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const clearFilters = () => {
    setSearchTerm('');
    setFilterMonth('');
    setFilterYear(new Date().getFullYear());
    setShowOnlyUnpaid(false);
  };

  const handleWhatsAppShare = (consumption) => {
    try {
      const balance = Math.abs(consumption.totalMoneyNeedPay - consumption.totalMoneyPaid);
      const balanceType = (consumption.totalMoneyNeedPay - consumption.totalMoneyPaid) > 0 ? 'חוב' : 'זכות';

      let message = `🔌 *קבלה על צריכת חשמל*\n`;
      message += `${'─'.repeat(30)}\n\n`;
      message += `📅 *תאריך:* ${new Date(consumption.date).toLocaleDateString('he-IL')}\n`;
      message += `👤 *שם:* ${consumption.userName}\n`;
      message += `🏠 *דירה:* ${consumption.apartmentNumber}\n`;
      message += `🚗 *חניה:* ${consumption.parkingNumber}\n`;
      message += `📞 *טלפון:* ${consumption.phoneNumber}\n\n`;

      message += `⚡ *פרטי צריכה:*\n`;
      message += `• מונה: ${consumption.counter.toFixed(2)}\n`;
      message += `• מחיר לקילוואט: ₪${consumption.powerConsumption.toFixed(2)}\n`;
      message += `• צריכה חודשית: ${consumption.totalPowerConsumptionPerMonth.toFixed(2)} kWh\n\n`;

      message += `💰 *פירוט כספי:*\n`;
      message += `• לתשלום: ${formatAmount(consumption.totalMoneyNeedPay)}\n`;
      message += `• שולם: ${formatAmount(consumption.totalMoneyPaid)}\n`;
      message += `• יתרה (${balanceType}): ${formatAmount(balance)}\n\n`;

      message += `${'─'.repeat(30)}\n`;
      message += `💻 מערכת ניהול ועד הבית\n`;
      message += `⏰ ${new Date().toLocaleString('he-IL')}`;

      const phoneNumber = consumption.phoneNumber;
      const whatsappResult = sendWhatsAppMessage(message, phoneNumber);

      if (whatsappResult) {
        setTimeout(() => {
          alert(`✅ הודעת WhatsApp נוצרה בהצלחה!\n\n📱 WhatsApp נפתח לשליחה ל${consumption.userName} (${phoneNumber})`);
        }, 500);
      } else {
        alert('⚠️ לא ניתן לפתוח WhatsApp. בדוק הגדרות הדפדפן.');
      }
    } catch (error) {
      console.error('❌ WhatsApp Share Error:', error);
      alert(`❌ שגיאה ביצירת הודעת WhatsApp: ${error.message}`);
    }
  };


  const filteredConsumptions = consumptions.filter(consumption => {
    const matchSearch =
      consumption.userName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      consumption.phoneNumber.includes(searchTerm) ||
      consumption.parkingNumber.toString().includes(searchTerm);

    // חישוב יתרה
    const balance = Math.abs(consumption.totalMoneyNeedPay - consumption.totalMoneyPaid);

    // סינון לפי יתרה
    const matchUnpaid = !showOnlyUnpaid || balance !== 0;

    if (!filterMonth) return matchSearch && matchUnpaid;

    const consumptionDate = new Date(consumption.date);
    const matchMonth = consumptionDate.getMonth() + 1 === parseInt(filterMonth);
    const matchYear = consumptionDate.getFullYear() === parseInt(filterYear);

    return matchSearch && matchMonth && matchYear && matchUnpaid;
  });

  const totalConsumption = filteredConsumptions.reduce((sum, c) => sum + c.totalPowerConsumptionPerMonth, 0);
  const totalAmount = filteredConsumptions.reduce((sum, c) => sum + c.totalMoneyNeedPay, 0);
  const totalPaid = filteredConsumptions.reduce((sum, c) => sum + c.totalMoneyPaid, 0);
  const totalUnpaid = totalAmount - totalPaid;

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.headerContent}>
          <h1>ניהול צריכת חשמל</h1>
          {(filterMonth || filterYear) && (
            <div className={styles.periodDisplay}>
              <Calendar size={16} />
              <span>
                {filterMonth ? `${filterMonth}/` : ''}{filterYear}
              </span>
            </div>
          )}
        </div>
        <div className={styles.headerActions}>
          <button
            className={styles.filterButton}
            onClick={() => setShowFilters(true)}
            title="סנן"
          >
            <Filter size={18} />
            סנן
            {(searchTerm || filterMonth || filterYear !== new Date().getFullYear() || showOnlyUnpaid) && (
              <span className={styles.activeFilterBadge}></span>
            )}
          </button>
          <button
            className={styles.addButton}
            onClick={() => navigate('/app/electric-vehicle/create')}
          >
            + הוסף צריכה
          </button>
        </div>
      </div>

      {error && (
        <div className={styles.error}>
          <p>{error}</p>
        </div>
      )}

      {showFilters && (
        <div className={styles.modalOverlay} onClick={() => setShowFilters(false)}>
          <div className={`${styles.modalContent} ${styles.filtersModal}`} onClick={e => e.stopPropagation()}>
            <div className={styles.modalHeader}>
              <h3>
                <Filter size={20} />
                סינון צריכה
              </h3>
              <button
                onClick={() => setShowFilters(false)}
                className={styles.userModalCloseButton}
                aria-label="סגור"
              >
                <X size={20} />
              </button>
            </div>

            <div className={styles.modalBody}>
              <div className={styles.formGroup}>
                <label>חיפוש</label>
                <div className={styles.searchBar}>
                  <input
                    type="text"
                    placeholder="חיפוש צריכה..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                  <Search size={20} className={styles.searchIcon} />
                </div>
              </div>

              <div className={styles.formGroup}>
                <label>חודש</label>
                <div className={styles.dateFilter}>
                  <select
                    value={filterMonth}
                    onChange={(e) => setFilterMonth(e.target.value)}
                    className={styles.dateSelect}
                  >
                    <option value="">כל החודשים</option>
                    <option value="1">ינואר</option>
                    <option value="2">פברואר</option>
                    <option value="3">מרץ</option>
                    <option value="4">אפריל</option>
                    <option value="5">מאי</option>
                    <option value="6">יוני</option>
                    <option value="7">יולי</option>
                    <option value="8">אוגוסט</option>
                    <option value="9">ספטמבר</option>
                    <option value="10">אוקטובר</option>
                    <option value="11">נובמבר</option>
                    <option value="12">דצמבר</option>
                  </select>
                  <Calendar size={18} className={styles.filterIcon} />
                </div>
              </div>

              <div className={styles.formGroup}>
                <label>שנה</label>
                <div className={styles.dateFilter}>
                  <select
                    value={filterYear}
                    onChange={(e) => setFilterYear(e.target.value)}
                    className={styles.dateSelect}
                  >
                    {[...Array(5)].map((_, i) => {
                      const year = new Date().getFullYear() - i;
                      return <option key={year} value={year}>{year}</option>;
                    })}
                  </select>
                  <Calendar size={18} className={styles.filterIcon} />
                </div>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={showOnlyUnpaid}
                    onChange={(e) => setShowOnlyUnpaid(e.target.checked)}
                  />
                  הצג חייבים בלבד
                </label>
              </div>
            </div>

            <div className={styles.modalActions}>
              {(searchTerm || filterMonth || filterYear !== new Date().getFullYear() || showOnlyUnpaid) && (
                <button
                  onClick={clearFilters}
                  className={styles.resetButton}
                  title="נקה מסננים"
                >
                  <RotateCcw size={16} />
                  נקה הכל
                </button>
              )}
              <button
                onClick={() => setShowFilters(false)}
                className={styles.confirmButton}
              >
                <Filter size={16} />
                החל
              </button>
            </div>
          </div>
        </div>
      )}

      <div className={styles.summary}>
        <div className={styles.summaryCard}>
          <h3>סה"כ צריכה</h3>
          <p>{totalConsumption.toFixed(2)} kWh</p>
        </div>
        <div className={styles.summaryCard}>
          <h3>סה"כ לתשלום</h3>
          <p>{formatAmount(totalAmount)}</p>
        </div>
        <div className={styles.summaryCard}>
          <h3>סה"כ שולם</h3>
          <p className={styles.paid}>{formatAmount(totalPaid)}</p>
        </div>
        <div className={styles.summaryCard}>
          <h3>יתרת חוב לדייר</h3>
          <p className={styles.unpaid}>{formatAmount(totalUnpaid)}</p>
        </div>
      </div>

      <div className={styles.tableContainer}>
        {loading ? (
          <div className={styles.loading}>טוען נתונים...</div>
        ) : filteredConsumptions.length === 0 ? (
          <div className={styles.noData}>אין רשומות להצגה</div>
        ) : (
          <>
            {/* Desktop Table View */}
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>תאריך</th>
                  <th>חניה</th>
                  <th>דירה</th>
                  <th>שם</th>
                  <th>טלפון</th>
                  <th>מונה</th>
                  <th>מחיר לקילוואט</th>
                  <th>צריכה (kWh)</th>
                  <th>לתשלום</th>
                  <th>שולם</th>
                  <th>יתרה</th>
                  <th>פעולות</th>
                </tr>
              </thead>
              <tbody>
                {filteredConsumptions.map((consumption) => {
                  const balance = Math.abs(consumption.totalMoneyNeedPay - consumption.totalMoneyPaid);
                  return (
                    <tr key={consumption.id}>
                      <td>{new Date(consumption.date).toLocaleDateString('he-IL')}</td>
                      <td>{consumption.parkingNumber}</td>
                      <td>{consumption.apartmentNumber}</td>
                      <td>{consumption.userName}</td>
                      <td>{consumption.phoneNumber}</td>
                      <td>{consumption.counter.toFixed(2)}</td>
                      <td>₪{consumption.powerConsumption.toFixed(2)}</td>
                      <td>{consumption.totalPowerConsumptionPerMonth.toFixed(2)}</td>
                      <td>{formatAmount(consumption.totalMoneyNeedPay)}</td>
                      <td className={styles.paid}>{formatAmount(consumption.totalMoneyPaid)}</td>
                      <td className={balance > 0 ? styles.unpaid : styles.paid}>
                        {formatAmount(balance)}
                      </td>
                      <td>
                        <ActionMenu
                          consumption={consumption}
                          onEdit={(cons) => navigate(`/app/electric-vehicle/edit/${cons.id}`)}
                          onDelete={handleDelete}
                          onWhatsAppShare={handleWhatsAppShare}
                          loading={loading}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Mobile Card View */}
            <div className={styles.mobileCardsContainer}>
              {filteredConsumptions.map((consumption) => {
                const balance = Math.abs(consumption.totalMoneyNeedPay - consumption.totalMoneyPaid);
                return (
                  <div key={consumption.id} className={styles.mobileCard}>
                    <div className={styles.mobileCardHeader}>
                      <div className={styles.mobileCardTitle}>
                        חניה {consumption.parkingNumber} - דירה {consumption.apartmentNumber}
                      </div>
                      <div className={styles.mobileCardDate}>
                        {new Date(consumption.date).toLocaleDateString('he-IL')}
                      </div>
                    </div>

                    <div className={styles.mobileCardRow}>
                      <span className={styles.mobileCardLabel}>שם:</span>
                      <span className={styles.mobileCardValue}>{consumption.userName}</span>
                    </div>

                    <div className={styles.mobileCardRow}>
                      <span className={styles.mobileCardLabel}>דירה:</span>
                      <span className={styles.mobileCardValue}>{consumption.apartmentNumber}</span>
                    </div>

                    <div className={styles.mobileCardRow}>
                      <span className={styles.mobileCardLabel}>חניה:</span>
                      <span className={styles.mobileCardValue}>{consumption.parkingNumber}</span>
                    </div>

                    <div className={styles.mobileCardRow}>
                      <span className={styles.mobileCardLabel}>טלפון:</span>
                      <span className={styles.mobileCardValue}>{consumption.phoneNumber}</span>
                    </div>

                    <div className={styles.mobileCardRow}>
                      <span className={styles.mobileCardLabel}>מונה:</span>
                      <span className={styles.mobileCardValue}>{consumption.counter.toFixed(2)}</span>
                    </div>

                    <div className={styles.mobileCardRow}>
                      <span className={styles.mobileCardLabel}>מחיר לקילוואט:</span>
                      <span className={styles.mobileCardValue}>₪{consumption.powerConsumption.toFixed(2)}</span>
                    </div>

                    <div className={styles.mobileCardRow}>
                      <span className={styles.mobileCardLabel}>צריכה:</span>
                      <span className={styles.mobileCardValue}>{consumption.totalPowerConsumptionPerMonth.toFixed(2)} kWh</span>
                    </div>

                    <div className={styles.mobileCardRow}>
                      <span className={styles.mobileCardLabel}>לתשלום:</span>
                      <span className={styles.mobileCardValue}>{formatAmount(consumption.totalMoneyNeedPay)}</span>
                    </div>

                    <div className={styles.mobileCardRow}>
                      <span className={styles.mobileCardLabel}>שולם:</span>
                      <span className={`${styles.mobileCardValue} ${styles.paid}`}>
                        {formatAmount(consumption.totalMoneyPaid)}
                      </span>
                    </div>

                    <div className={styles.mobileCardRow}>
                      <span className={styles.mobileCardLabel}>יתרה:</span>
                      <span className={`${styles.mobileCardValue} ${balance > 0 ? styles.unpaid : styles.paid}`}>
                        {formatAmount(balance)}
                      </span>
                    </div>

                    <div className={styles.mobileCardActions}>
                      <ActionMenu
                        consumption={consumption}
                        onEdit={(cons) => navigate(`/app/electric-vehicle/edit/${cons.id}`)}
                        onDelete={handleDelete}
                        onWhatsAppShare={handleWhatsAppShare}
                        loading={loading}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default ElectricVehicleList;
