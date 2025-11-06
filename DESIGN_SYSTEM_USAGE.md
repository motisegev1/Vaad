# 🎨 Vaad App - Design System Usage Guide

## Overview
This guide shows you how to use the design system across ALL your pages - Dashboard, Payments, Expenses, Users, Tasks, Events, and more.

---

## 📊 Tables - Responsive Design

### Basic Table Usage

The table system automatically converts to **mobile cards** on small screens!

```jsx
<div className="table-container">
  <table className="table">
    <thead>
      <tr>
        <th>שם</th>
        <th>דירה</th>
        <th>סכום</th>
        <th>סטטוס</th>
        <th>פעולות</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td data-label="שם">ישראל ישראלי</td>
        <td data-label="דירה">12</td>
        <td data-label="סכום">₪500</td>
        <td data-label="סטטוס">
          <span className="table-badge table-badge-success">שולם</span>
        </td>
        <td data-label="פעולות">
          <div className="table-actions">
            <button className="table-action-btn">✏️</button>
            <button className="table-action-btn table-action-btn-danger">🗑️</button>
          </div>
        </td>
      </tr>
    </tbody>
  </table>
</div>
```

**IMPORTANT**: Add `data-label` attribute to each `<td>` - this becomes the label on mobile!

### Table with Search & Filters

```jsx
<div className="table-toolbar">
  <div className="table-search">
    <input
      type="text"
      className="table-search-input"
      placeholder="חפש..."
    />
    <Search className="table-search-icon" />
  </div>

  <div className="table-filters">
    <button className="table-filter-btn active">הכל</button>
    <button className="table-filter-btn">שולם</button>
    <button className="table-filter-btn">ממתין</button>
  </div>
</div>
```

### Table Pagination

```jsx
<div className="table-pagination">
  <div className="table-pagination-info">
    מציג 1-10 מתוך 50
  </div>
  <div className="table-pagination-controls">
    <button className="table-pagination-btn">❮</button>
    <button className="table-pagination-btn active">1</button>
    <button className="table-pagination-btn">2</button>
    <button className="table-pagination-btn">3</button>
    <button className="table-pagination-btn">❯</button>
  </div>
</div>
```

### Status Badges

```jsx
<span className="table-badge table-badge-success">✓ שולם</span>
<span className="table-badge table-badge-error">✗ לא שולם</span>
<span className="table-badge table-badge-warning">⚠ ממתין</span>
<span className="table-badge table-badge-info">ℹ מידע</span>
<span className="table-badge table-badge-neutral">-</span>
```

### Table Variants

```jsx
{/* Striped rows */}
<table className="table table-striped">

{/* Bordered */}
<table className="table table-bordered">

{/* Compact (less padding) */}
<table className="table table-compact">
```

### Loading State

```jsx
<div className="table-container table-loading">
  <table className="table">...</table>
  <div className="table-loading-overlay">
    <div className="table-loading-spinner"></div>
    <div className="table-loading-text">טוען נתונים...</div>
  </div>
</div>
```

### Empty State

```jsx
<div className="table-empty">
  <FileText className="table-empty-icon" />
  <div className="table-empty-title">אין נתונים להצגה</div>
  <div className="table-empty-message">לא נמצאו תוצאות</div>
</div>
```

---

## 📈 Dashboard Components

### Stat Cards (4 variants)

```jsx
<div className="dashboard-grid">
  {/* Primary (blue) */}
  <div className="stat-card stat-card-primary">
    <div className="stat-card-header">
      <div className="stat-card-icon">
        <Users />
      </div>
      <div className="stat-card-trend stat-card-trend-up">
        ↑ 12%
      </div>
    </div>
    <div className="stat-card-body">
      <span className="stat-card-label">סך הכל דיירים</span>
      <div className="stat-card-value">248</div>
      <div className="stat-card-subtitle">+24 החודש</div>
    </div>
  </div>

  {/* Success (green) */}
  <div className="stat-card stat-card-success">
    <div className="stat-card-header">
      <div className="stat-card-icon">
        <Check />
      </div>
      <div className="stat-card-trend stat-card-trend-up">
        ↑ 8%
      </div>
    </div>
    <div className="stat-card-body">
      <span className="stat-card-label">תשלומים</span>
      <div className="stat-card-value">₪45,200</div>
      <div className="stat-card-subtitle">החודש</div>
    </div>
  </div>

  {/* Warning (yellow) */}
  <div className="stat-card stat-card-warning">
    <div className="stat-card-header">
      <div className="stat-card-icon">
        <AlertTriangle />
      </div>
    </div>
    <div className="stat-card-body">
      <span className="stat-card-label">תשלומים ממתינים</span>
      <div className="stat-card-value">12</div>
      <div className="stat-card-subtitle">דורש טיפול</div>
    </div>
  </div>

  {/* Error (red) */}
  <div className="stat-card stat-card-error">
    <div className="stat-card-header">
      <div className="stat-card-icon">
        <CreditCard />
      </div>
      <div className="stat-card-trend stat-card-trend-down">
        ↓ 5%
      </div>
    </div>
    <div className="stat-card-body">
      <span className="stat-card-label">חובות</span>
      <div className="stat-card-value">₪8,500</div>
      <div className="stat-card-subtitle">-₪2,000 מהחודש הקודם</div>
    </div>
  </div>
</div>
```

### List Card (for recent activity, tasks, etc.)

```jsx
<div className="list-card">
  <div className="list-card-header">
    <h3 className="list-card-title">פעילות אחרונה</h3>
  </div>
  <div className="list-card-body">
    <div className="list-card-item">
      <div className="list-card-item-content">
        <div className="list-card-item-icon">
          <User />
        </div>
        <div className="list-card-item-text">
          <div className="list-card-item-title">תשלום חדש</div>
          <div className="list-card-item-subtitle">דירה 12 - ישראל ישראלי</div>
        </div>
      </div>
      <div className="list-card-item-value">₪500</div>
    </div>
    {/* More items... */}
  </div>
  <div className="list-card-footer">
    <a href="#" className="list-card-footer-link">צפה בהכל ←</a>
  </div>
</div>
```

### Alert Cards

```jsx
{/* Success */}
<div className="alert-card alert-card-success">
  <Check className="alert-card-icon" />
  <div className="alert-card-content">
    <div className="alert-card-title">הצלחה!</div>
    <div className="alert-card-message">התשלום עודכן בהצלחה</div>
  </div>
</div>

{/* Error */}
<div className="alert-card alert-card-error">
  <X className="alert-card-icon" />
  <div className="alert-card-content">
    <div className="alert-card-title">שגיאה</div>
    <div className="alert-card-message">לא הצלחנו לעדכן את הנתונים</div>
  </div>
</div>

{/* Warning */}
<div className="alert-card alert-card-warning">
  <AlertTriangle className="alert-card-icon" />
  <div className="alert-card-content">
    <div className="alert-card-title">אזהרה</div>
    <div className="alert-card-message">יש 5 תשלומים ממתינים</div>
  </div>
</div>

{/* Info */}
<div className="alert-card alert-card-info">
  <Info className="alert-card-icon" />
  <div className="alert-card-content">
    <div className="alert-card-title">מידע</div>
    <div className="alert-card-message">המערכת תתעדכן מחר בשעה 10:00</div>
  </div>
</div>
```

### Progress Card

```jsx
<div className="progress-card">
  <div className="progress-card-header">
    <span className="progress-card-label">יעד חודשי</span>
    <span className="progress-card-value">75%</span>
  </div>
  <div className="progress-card-bar">
    <div className="progress-card-fill" style={{width: '75%'}}></div>
  </div>
  <div className="progress-card-subtitle">
    ₪37,500 מתוך ₪50,000
  </div>
</div>
```

### Quick Actions

```jsx
<div className="quick-actions">
  <a href="/users/add" className="quick-action-btn">
    <div className="quick-action-icon">
      <UserPlus />
    </div>
    <span className="quick-action-label">הוסף דייר</span>
  </a>

  <a href="/payments/add" className="quick-action-btn">
    <div className="quick-action-icon">
      <CreditCard />
    </div>
    <span className="quick-action-label">רשום תשלום</span>
  </a>

  <a href="/expenses/add" className="quick-action-btn">
    <div className="quick-action-icon">
      <Receipt />
    </div>
    <span className="quick-action-label">הוצאה חדשה</span>
  </a>

  <a href="/tasks/add" className="quick-action-btn">
    <div className="quick-action-icon">
      <CheckSquare />
    </div>
    <span className="quick-action-label">משימה חדשה</span>
  </a>
</div>
```

---

## 🎯 Mobile Utilities

### Form Validation States

```jsx
{/* Success input */}
<input className="formInput input-success" />

{/* Error input */}
<input className="formInput input-error" />

{/* Warning input */}
<input className="formInput input-warning" />

{/* Validation message */}
<div className="validation-message validation-message-success">
  ✓ הכתובת תקינה
</div>

<div className="validation-message validation-message-error">
  ✗ השדה הזה חובה
</div>
```

### Loading Spinners

```jsx
{/* Standard spinner */}
<div className="spinner"></div>

{/* Small */}
<div className="spinner spinner-sm"></div>

{/* Large */}
<div className="spinner spinner-lg"></div>

{/* Dots spinner */}
<div className="spinner-dots">
  <div className="spinner-dot"></div>
  <div className="spinner-dot"></div>
  <div className="spinner-dot"></div>
</div>

{/* Full spinner container */}
<div className="spinner-container">
  <div className="spinner"></div>
  <div>טוען...</div>
</div>
```

### Skeleton Screens

```jsx
<div className="skeleton skeleton-text"></div>
<div className="skeleton skeleton-heading"></div>
<div className="skeleton skeleton-card"></div>
<div className="skeleton skeleton-avatar"></div>
<div className="skeleton skeleton-button"></div>
```

### Toast Notifications

```jsx
<div className="toast toast-success">
  ✓ הנתונים נשמרו בהצלחה
</div>

<div className="toast toast-error">
  ✗ שגיאה בשמירת הנתונים
</div>

<div className="toast toast-warning">
  ⚠ יש לך 3 התראות חדשות
</div>

<div className="toast toast-info">
  ℹ המערכת תתעדכן בקרוב
</div>
```

### Touch-Friendly Buttons

```jsx
<button className="btn-touch touch-feedback">
  לחץ כאן
</button>

{/* With loading state */}
<button className="btn-touch btn-loading">
  שומר...
</button>
```

### Mobile-Friendly Cards

```jsx
<div className="card-mobile">
  <div className="card-mobile-header">
    <h3 className="card-mobile-title">כותרת הכרטיס</h3>
  </div>
  <div className="card-mobile-body">
    תוכן הכרטיס כאן...
  </div>
</div>
```

---

## 🎨 Design Tokens

### Colors

Use CSS variables for consistent colors:

```css
/* Primary colors */
var(--color-primary-500)  /* Main blue */
var(--color-primary-600)  /* Darker blue */

/* Semantic colors */
var(--color-success)      /* Green */
var(--color-error)        /* Red */
var(--color-warning)      /* Yellow */
var(--color-info)         /* Light blue */

/* Grays */
var(--color-gray-50)      /* Lightest */
var(--color-gray-900)     /* Darkest */
```

### Spacing

```css
var(--space-xs)    /* 4px */
var(--space-sm)    /* 8px */
var(--space-md)    /* 16px */
var(--space-lg)    /* 24px */
var(--space-xl)    /* 32px */
var(--space-2xl)   /* 48px */
```

### Border Radius

```css
var(--radius-sm)    /* 4px */
var(--radius-md)    /* 8px */
var(--radius-lg)    /* 12px */
var(--radius-xl)    /* 16px */
var(--radius-2xl)   /* 20px */
var(--radius-full)  /* 9999px (circles) */
```

### Shadows

```css
var(--shadow-sm)    /* Subtle */
var(--shadow-md)    /* Standard */
var(--shadow-lg)    /* Elevated */
var(--shadow-xl)    /* High elevation */
var(--shadow-2xl)   /* Maximum elevation */
```

---

## 📱 Responsive Design

### Breakpoints

```css
/* Mobile first! */
@media (max-width: 640px)  { /* Mobile */ }
@media (max-width: 768px)  { /* Tablet */ }
@media (max-width: 1024px) { /* Small desktop */ }
@media (min-width: 1025px) { /* Desktop */ }
```

### Mobile Utilities

```jsx
{/* Hide on mobile */}
<div className="hide-on-mobile">Desktop only</div>

{/* Hide on desktop */}
<div className="hide-on-desktop">Mobile only</div>

{/* Full width on mobile */}
<div className="full-width-mobile">Responsive width</div>
```

---

## 🌓 Dark Mode

All components support dark mode automatically! Dark mode activates based on system preference.

Test with:
```javascript
// In browser console
document.documentElement.style.colorScheme = 'dark'
```

---

## 🚀 Quick Start Checklist

For each page (Payments, Expenses, Users, etc.):

- [ ] Replace old table with `<div class="table-container"><table class="table">...</table></div>`
- [ ] Add `data-label` to all `<td>` elements
- [ ] Use `table-badge` classes for status indicators
- [ ] Use `table-action-btn` for action buttons
- [ ] Add dashboard stat cards at the top
- [ ] Add search/filter toolbar if needed
- [ ] Add pagination if displaying many items
- [ ] Test on mobile (< 768px width)
- [ ] Verify dark mode works

---

## 📚 Component Library Summary

**Created:**
- ✅ `tables.css` - Responsive table system (600+ lines)
- ✅ `dashboard.css` - Dashboard components (500+ lines)
- ✅ `mobile-utilities.css` - Mobile enhancements (750+ lines)
- ✅ `design-tokens.css` - Design variables (580 lines)
- ✅ `typography.css` - Font system (180 lines)
- ✅ `animations.css` - Animation library (350 lines)

**Total:** 2,960+ lines of production-ready CSS!

---

*🎨 Your design system is ready to transform all 46+ pages!*
