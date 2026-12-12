import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
    LineChart, Line, AreaChart, Area
} from 'recharts';

// Import fetch functions
import { getListPaymentsByBuildingId } from '../../Fetch/fetchPayment';
import { getExpenses } from '../../Fetch/fetchExpenses';
import { getTasks } from '../../Fetch/fetchTasks';
import { getListUsers } from '../../Fetch/fetchUser';

import SearchableSelect from '../../components/ui/SearchableSelect';
import { Icon, KpiCard, EmptyState, Spinner } from '../../components/ui/kit';

// Chart colours (design tokens)
const CHART = {
    revenue: '#005C55',     // primary
    expenses: '#7F4025',    // tertiary
    net: '#515F74',         // secondary
    fixed: '#0F766E',       // primary-container
    variable: '#9C573A',    // tertiary-container
    completed: '#005C55',
    inProgress: '#9C573A',
    pending: '#BDC9C6',
    grid: '#E1E8EF',
    axis: '#3E4947'
};

const Reports = ({ onNavigateBack }) => {
    const navigate = useNavigate();

    // State for data
    const [paymentsData, setPaymentsData] = useState([]);
    const [expensesData, setExpensesData] = useState([]);
    const [tasksData, setTasksData] = useState([]);
    const [usersData, setUsersData] = useState([]);
    const [buildingData, setBuildingData] = useState(null);

    // State for UI
    const [activeReport, setActiveReport] = useState('revenue'); // revenue, expenses, tasks
    const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
    const [isLoading, setIsLoading] = useState(false);
    const [dateRange, setDateRange] = useState('year'); // year, 6months, 3months

    // Load data on component mount
    useEffect(() => {
        loadReportsData();
    }, []);

    const loadReportsData = async () => {
        setIsLoading(true);
        try {
            const storedUser = localStorage.getItem('user');
            if (storedUser) {
                const user = JSON.parse(storedUser);
                const buildingId = user.buildingId;

                if (!buildingId) {
                    return;
                }

                // Load all data in parallel
                const [payments, expenses, tasks, users] = await Promise.all([
                    getListPaymentsByBuildingId(buildingId),
                    getExpenses(buildingId),
                    getTasks(buildingId),
                    getListUsers(buildingId)
                ]);

                setPaymentsData(payments || []);
                setExpensesData(expenses?.data || expenses || []);
                setTasksData(tasks?.tasks || tasks || []);
                setUsersData(users || []);
            }
        } catch (error) {
        } finally {
            setIsLoading(false);
        }
    };

    // Process revenue data by month
    const processRevenueData = () => {
        const monthlyData = {};
        const currentDate = new Date();

        // Initialize all months for selected year
        for (let month = 1; month <= 12; month++) {
            const monthKey = `${selectedYear}-${month.toString().padStart(2, '0')}`;
            monthlyData[monthKey] = {
                month: new Date(selectedYear, month - 1).toLocaleDateString('he-IL', { month: 'short' }),
                revenue: 0,
                transactions: 0,
                users: usersData.length
            };
        }

        // Process payments
        paymentsData.forEach(payment => {
            const paymentDate = new Date(payment.Date || payment.date);
            if (paymentDate.getFullYear() === selectedYear) {
                const monthKey = `${paymentDate.getFullYear()}-${(paymentDate.getMonth() + 1).toString().padStart(2, '0')}`;
                if (monthlyData[monthKey]) {
                    monthlyData[monthKey].revenue += payment.Amount || payment.amount || 0;
                    monthlyData[monthKey].transactions += 1;
                }
            }
        });

        return Object.values(monthlyData);
    };

    // Process expenses data by month
    const processExpensesData = () => {
        const monthlyData = {};

        // Initialize all months for selected year
        for (let month = 1; month <= 12; month++) {
            const monthKey = `${selectedYear}-${month.toString().padStart(2, '0')}`;
            monthlyData[monthKey] = {
                month: new Date(selectedYear, month - 1).toLocaleDateString('he-IL', { month: 'short' }),
                expenses: 0,
                transactions: 0,
                categories: new Set()
            };
        }

        // Process expenses
        expensesData.forEach(expense => {
            const expenseDate = new Date(expense.Date || expense.date);
            if (expenseDate.getFullYear() === selectedYear) {
                const monthKey = `${expenseDate.getFullYear()}-${(expenseDate.getMonth() + 1).toString().padStart(2, '0')}`;
                if (monthlyData[monthKey]) {
                    monthlyData[monthKey].expenses += expense.Amount || expense.amount || 0;
                    monthlyData[monthKey].transactions += 1;
                    if (expense.Category || expense.category) {
                        monthlyData[monthKey].categories.add(expense.Category || expense.category);
                    }
                }
            }
        });

        // Convert categories Set to count
        Object.values(monthlyData).forEach(item => {
            item.categories = item.categories.size;
        });

        return Object.values(monthlyData);
    };

    // Process fixed expenses data by month (הוצאות קבועות)
    const processFixedExpensesData = () => {
        const monthlyData = {};

        // Initialize all months for selected year
        for (let month = 1; month <= 12; month++) {
            const monthKey = `${selectedYear}-${month.toString().padStart(2, '0')}`;
            monthlyData[monthKey] = {
                month: new Date(selectedYear, month - 1).toLocaleDateString('he-IL', { month: 'short' }),
                fixedExpenses: 0,
                transactions: 0,
                categories: new Set()
            };
        }

        // Process only fixed expenses (ExpenseType = "קבועה")
        expensesData.forEach(expense => {
            const expenseDate = new Date(expense.Date || expense.date);
            const expenseType = expense.ExpenseType || expense.expenseType;

            if (expenseDate.getFullYear() === selectedYear && expenseType === 'קבועה') {
                const monthKey = `${expenseDate.getFullYear()}-${(expenseDate.getMonth() + 1).toString().padStart(2, '0')}`;
                if (monthlyData[monthKey]) {
                    monthlyData[monthKey].fixedExpenses += expense.Amount || expense.amount || 0;
                    monthlyData[monthKey].transactions += 1;
                    if (expense.Category || expense.category) {
                        monthlyData[monthKey].categories.add(expense.Category || expense.category);
                    }
                }
            }
        });

        // Convert categories Set to count
        Object.values(monthlyData).forEach(item => {
            item.categories = item.categories.size;
        });

        return Object.values(monthlyData);
    };

    const processVariableExpensesData = () => {
        const monthlyData = {};

        // Initialize all months for selected year
        for (let month = 1; month <= 12; month++) {
            const monthKey = `${selectedYear}-${month.toString().padStart(2, '0')}`;
            monthlyData[monthKey] = {
                month: new Date(selectedYear, month - 1).toLocaleDateString('he-IL', { month: 'short' }),
                variableExpenses: 0,
                transactions: 0,
                categories: new Set()
            };
        }

        // Process only variable expenses (ExpenseType = "משתנה")
        expensesData.forEach(expense => {
            const expenseDate = new Date(expense.Date || expense.date);
            const expenseType = expense.ExpenseType || expense.expenseType;

            if (expenseDate.getFullYear() === selectedYear && expenseType === 'משתנה') {
                const monthKey = `${expenseDate.getFullYear()}-${(expenseDate.getMonth() + 1).toString().padStart(2, '0')}`;
                if (monthlyData[monthKey]) {
                    monthlyData[monthKey].variableExpenses += expense.Amount || expense.amount || 0;
                    monthlyData[monthKey].transactions += 1;
                    if (expense.Category || expense.category) {
                        monthlyData[monthKey].categories.add(expense.Category || expense.category);
                    }
                }
            }
        });

        // Convert categories Set to count
        Object.values(monthlyData).forEach(item => {
            item.categories = item.categories.size;
        });

        return Object.values(monthlyData);
    };

    // Process net profit data by month
    const processNetProfitData = () => {
        const monthlyData = {};

        // Initialize all months for selected year
        for (let month = 1; month <= 12; month++) {
            const monthKey = `${selectedYear}-${month.toString().padStart(2, '0')}`;
            monthlyData[monthKey] = {
                month: new Date(selectedYear, month - 1).toLocaleDateString('he-IL', { month: 'short' }),
                revenue: 0,
                expenses: 0,
                netProfit: 0,
                transactions: 0
            };
        }

        // Process payments (revenue)
        paymentsData.forEach(payment => {
            const paymentDate = new Date(payment.Date || payment.date);
            if (paymentDate.getFullYear() === selectedYear) {
                const monthKey = `${paymentDate.getFullYear()}-${(paymentDate.getMonth() + 1).toString().padStart(2, '0')}`;
                if (monthlyData[monthKey]) {
                    monthlyData[monthKey].revenue += payment.Amount || payment.amount || 0;
                    monthlyData[monthKey].transactions += 1;
                }
            }
        });

        // Process expenses
        expensesData.forEach(expense => {
            const expenseDate = new Date(expense.Date || expense.date);
            if (expenseDate.getFullYear() === selectedYear) {
                const monthKey = `${expenseDate.getFullYear()}-${(expenseDate.getMonth() + 1).toString().padStart(2, '0')}`;
                if (monthlyData[monthKey]) {
                    monthlyData[monthKey].expenses += expense.Amount || expense.amount || 0;
                }
            }
        });

        // Calculate net profit for each month
        Object.values(monthlyData).forEach(item => {
            item.netProfit = item.revenue - item.expenses;
        });

        return Object.values(monthlyData);
    };

    // Process tasks data by month
    const processTasksData = () => {
        const monthlyData = {};

        // Initialize all months for selected year
        for (let month = 1; month <= 12; month++) {
            const monthKey = `${selectedYear}-${month.toString().padStart(2, '0')}`;
            monthlyData[monthKey] = {
                month: new Date(selectedYear, month - 1).toLocaleDateString('he-IL', { month: 'short' }),
                total: 0,
                completed: 0,
                inProgress: 0,
                pending: 0
            };
        }

        // Process tasks
        tasksData.forEach(task => {
            const taskDate = new Date(task.date || task.Date);
            if (taskDate.getFullYear() === selectedYear) {
                const monthKey = `${taskDate.getFullYear()}-${(taskDate.getMonth() + 1).toString().padStart(2, '0')}`;
                if (monthlyData[monthKey]) {
                    monthlyData[monthKey].total += 1;

                    const status = task.status || task.Status;
                    if (status === 'הושלם') {
                        monthlyData[monthKey].completed += 1;
                    } else if (status === 'בטיפול') {
                        monthlyData[monthKey].inProgress += 1;
                    } else {
                        monthlyData[monthKey].pending += 1;
                    }
                }
            }
        });

        return Object.values(monthlyData);
    };

    // Get available years from data
    const getAvailableYears = () => {
        const years = new Set();
        const currentYear = new Date().getFullYear();

        // Add current year and previous years
        years.add(currentYear);
        years.add(currentYear - 1);
        years.add(currentYear - 2);

        // Add years from payments
        paymentsData.forEach(payment => {
            const year = new Date(payment.Date || payment.date).getFullYear();
            if (year >= 2020) years.add(year);
        });

        // Add years from expenses
        expensesData.forEach(expense => {
            const year = new Date(expense.Date || expense.date).getFullYear();
            if (year >= 2020) years.add(year);
        });

        return Array.from(years).sort((a, b) => b - a);
    };

    // Calculate summary statistics
    const getSummaryStats = (data, type) => {
        if (!data || data.length === 0) return { total: 0, average: 0, peak: 0, growth: 0 };

        let total = 0;
        let peak = 0;
        let field;

        // Determine the field name based on type
        switch (type) {
            case 'revenue':
                field = 'revenue';
                break;
            case 'expenses':
                field = 'expenses';
                break;
            case 'fixedExpenses':
                field = 'fixedExpenses';
                break;
            case 'variableExpenses':
                field = 'variableExpenses';
                break;
            case 'netProfit':
                field = 'netProfit';
                break;
            default:
                field = 'total';
        }

        data.forEach(item => {
            const value = item[field] || 0;
            total += value;
            if (value > peak) peak = value;
        });

        const average = data.length > 0 ? total / data.length : 0;

        // Calculate growth (comparing first and last non-zero values)
        const firstValue = data.find(item => item[field] > 0)?.[field] || 0;
        const lastValue = data.slice().reverse().find(item => item[field] > 0)?.[field] || 0;
        const growth = firstValue > 0 ? ((lastValue - firstValue) / firstValue) * 100 : 0;

        return { total, average, peak, growth };
    };


    // Handle navigation
    const handleNavigateBack = () => {
        if (onNavigateBack) {
            onNavigateBack();
        } else if (navigate) {
            navigate('/app/dashboard');
        }
    };

    const revenueData = processRevenueData();
    const expensesDataProcessed = processExpensesData();
    const netProfitData = processNetProfitData();
    const tasksDataProcessed = processTasksData();
    const availableYears = getAvailableYears();

    const revenueStats = getSummaryStats(revenueData, 'revenue');
    const expensesStats = getSummaryStats(expensesDataProcessed, 'expenses');
    const netProfitStats = getSummaryStats(netProfitData, 'netProfit');
    const tasksStats = getSummaryStats(tasksDataProcessed, 'tasks');

    // Expenses by category for the selected year (display only)
    const processExpensesByCategory = () => {
        const categories = {};
        expensesData.forEach(expense => {
            const expenseDate = new Date(expense.Date || expense.date);
            if (expenseDate.getFullYear() !== selectedYear) return;
            const category = expense.Category || expense.category || 'ללא קטגוריה';
            categories[category] = (categories[category] || 0) + (expense.Amount || expense.amount || 0);
        });
        return Object.entries(categories)
            .map(([name, total]) => ({ name, total }))
            .sort((a, b) => b.total - a.total);
    };

    const formatMoney = (value) => {
        const rounded = Math.round(value || 0);
        return `${rounded < 0 ? '-' : ''}₪${Math.abs(rounded).toLocaleString()}`;
    };
    const formatCompact = (value) => {
        const abs = Math.abs(value || 0);
        const sign = (value || 0) < 0 ? '-' : '';
        if (abs >= 1000000) return `${sign}₪${(abs / 1000000).toFixed(1)}M`;
        if (abs >= 1000) return `${sign}₪${(abs / 1000).toFixed(1)}K`;
        return `${sign}₪${Math.round(abs)}`;
    };
    const formatGrowth = (growth) => `${growth > 0 ? '+' : ''}${growth.toFixed(1)}%`;

    // Shared chart styling
    const axisTick = { fill: CHART.axis, fontSize: 12, fontFamily: 'Assistant, sans-serif' };
    const chartGrid = <CartesianGrid stroke={CHART.grid} strokeDasharray="0" vertical={false} />;
    const xAxis = <XAxis dataKey="month" reversed tick={axisTick} tickLine={false} axisLine={{ stroke: CHART.grid }} interval={0} padding={{ left: 14, right: 14 }} />;
    const moneyYAxis = <YAxis orientation="right" tick={axisTick} tickLine={false} axisLine={false} width={56} tickFormatter={formatCompact} />;
    const countYAxis = <YAxis orientation="right" tick={axisTick} tickLine={false} axisLine={false} width={32} allowDecimals={false} />;
    const tooltipProps = {
        labelStyle: { direction: 'rtl', fontWeight: 600, color: '#0B1C30' },
        contentStyle: {
            direction: 'rtl',
            background: '#FFFFFF',
            border: `1px solid ${CHART.grid}`,
            borderRadius: 8,
            fontFamily: 'Assistant, sans-serif',
            fontSize: 13
        },
        cursor: { fill: 'rgba(0, 92, 85, 0.06)' }
    };
    const legendProps = {
        iconType: 'square',
        iconSize: 10,
        wrapperStyle: { direction: 'rtl', fontFamily: 'Assistant, sans-serif', fontSize: 13, color: CHART.axis }
    };

    const ChartCard = ({ title, subtitle, children, className = '', height = 280 }) => (
        <div className={`p-gutter-lg lg:p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-lg min-w-0 ${className}`}>
            <div className="flex flex-col gap-gutter-xs">
                <h3 className="font-headline text-title-lg text-light-on-surface">{title}</h3>
                {subtitle && <span className="font-body text-body-md text-light-on-surface-variant">{subtitle}</span>}
            </div>
            <div style={{ height }} className="w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                    {children}
                </ResponsiveContainer>
            </div>
        </div>
    );

    const SectionTitle = ({ icon, children }) => (
        <h2 className="flex items-center gap-gutter-sm font-headline text-headline-md text-light-on-surface">
            <Icon name={icon} className="text-light-primary" />
            {children}
        </h2>
    );

    const renderRevenueReport = () => (
        <div className="flex flex-col gap-gutter-lg">
            <SectionTitle icon="trending_up">דוח הכנסות {selectedYear}</SectionTitle>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-lg">
                <KpiCard label='סה"כ הכנסות' value={formatMoney(revenueStats.total)} icon="payments" tone="primary" valueDir="ltr" />
                <KpiCard label="ממוצע חודשי" value={formatMoney(revenueStats.average)} icon="calendar_month" valueDir="ltr" />
                <KpiCard label="דיירים בבניין" value={usersData.length} icon="group" />
                <KpiCard label="צמיחה שנתית" value={formatGrowth(revenueStats.growth)} icon={revenueStats.growth >= 0 ? 'trending_up' : 'trending_down'} tone={revenueStats.growth >= 0 ? 'primary' : 'error'} valueDir="ltr" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
                <ChartCard title="הכנסות חודשיות">
                    <AreaChart data={revenueData} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                        {chartGrid}{xAxis}{moneyYAxis}
                        <Tooltip {...tooltipProps} formatter={(value) => [formatMoney(value), 'הכנסות']} />
                        <Area type="monotone" dataKey="revenue" stroke={CHART.revenue} strokeWidth={2} fill={CHART.revenue} fillOpacity={0.12} />
                    </AreaChart>
                </ChartCard>
                <ChartCard title="מספר תשלומים חודשיים">
                    <BarChart data={revenueData} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                        {chartGrid}{xAxis}{countYAxis}
                        <Tooltip {...tooltipProps} formatter={(value) => [value, 'תשלומים']} />
                        <Bar dataKey="transactions" fill={CHART.revenue} radius={[3, 3, 0, 0]} maxBarSize={28} />
                    </BarChart>
                </ChartCard>
            </div>
        </div>
    );

    // Process fixed expenses by supplier
    const processFixedExpensesBySupplier = () => {
        const supplierData = {};

        // Process only fixed expenses (ExpenseType = "קבועה")
        expensesData.forEach(expense => {
            const expenseDate = new Date(expense.Date || expense.date);
            const expenseType = expense.ExpenseType || expense.expenseType;

            if (expenseDate.getFullYear() === selectedYear && expenseType === 'קבועה') {
                // Get supplier name from PaidTo or Vendor field
                const supplier = expense.PaidTo || expense.paidTo || expense.Vendor || expense.vendor || 'לא צוין';

                if (!supplierData[supplier]) {
                    supplierData[supplier] = {
                        name: supplier,
                        total: 0,
                        count: 0,
                        monthlyAverage: 0
                    };
                }

                supplierData[supplier].total += expense.Amount || expense.amount || 0;
                supplierData[supplier].count += 1;
            }
        });

        // Calculate monthly average for each supplier
        Object.values(supplierData).forEach(supplier => {
            supplier.monthlyAverage = supplier.count > 0 ? supplier.total / supplier.count : 0;
        });

        // Convert to array and sort by total (descending)
        return Object.values(supplierData).sort((a, b) => b.total - a.total);
    };

    const renderExpensesReport = () => {
        const fixedExpensesData = processFixedExpensesData();
        const variableExpensesData = processVariableExpensesData();
        const fixedExpensesBySupplier = processFixedExpensesBySupplier();
        const expensesByCategory = processExpensesByCategory();
        const categoryTotal = expensesByCategory.reduce((sum, item) => sum + item.total, 0);
        const categoryBarColors = ['bg-light-primary', 'bg-light-secondary', 'bg-light-tertiary', 'bg-light-outline'];

        // Calculate stats for fixed and variable expenses
        const fixedExpensesStats = getSummaryStats(fixedExpensesData, 'fixedExpenses');
        const variableExpensesStats = getSummaryStats(variableExpensesData, 'variableExpenses');
        const maxSupplierTotal = fixedExpensesBySupplier[0]?.total || 0;

        return (
            <div className="flex flex-col gap-gutter-lg">
                <SectionTitle icon="receipt_long">דוח הוצאות {selectedYear}</SectionTitle>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-lg">
                    <KpiCard label='סה"כ הוצאות' value={formatMoney(expensesStats.total)} icon="receipt_long" valueDir="ltr" />
                    <KpiCard label="הוצאות קבועות" value={formatMoney(fixedExpensesStats.total)} icon="event_repeat" tone="primary" valueDir="ltr" />
                    <KpiCard label="הוצאות משתנות" value={formatMoney(variableExpensesStats.total)} icon="shuffle" tone="secondary" valueDir="ltr" />
                    <KpiCard label="מספר הוצאות" value={expensesDataProcessed.reduce((sum, item) => sum + item.transactions, 0)} icon="tag" />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
                    <ChartCard
                        className="lg:col-span-8"
                        title="הוצאות קבועות מול משתנות"
                        subtitle={`סה"כ ${formatMoney(expensesStats.total)} בשנת ${selectedYear}`}
                    >
                        <BarChart
                            data={expensesDataProcessed.map((item, index) => ({
                                ...item,
                                fixedExpenses: fixedExpensesData[index]?.fixedExpenses || 0,
                                variableExpenses: variableExpensesData[index]?.variableExpenses || 0
                            }))}
                            margin={{ top: 8, right: 0, left: 0, bottom: 0 }}
                        >
                            {chartGrid}{xAxis}{moneyYAxis}
                            <Tooltip
                                {...tooltipProps}
                                formatter={(value, name) => [formatMoney(value), name]}
                            />
                            <Legend {...legendProps} />
                            <Bar dataKey="fixedExpenses" fill={CHART.fixed} name="הוצאות קבועות" radius={[3, 3, 0, 0]} maxBarSize={16} />
                            <Bar dataKey="variableExpenses" fill={CHART.variable} name="הוצאות משתנות" radius={[3, 3, 0, 0]} maxBarSize={16} />
                        </BarChart>
                    </ChartCard>

                    <div className="lg:col-span-4 p-gutter-lg lg:p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-lg">
                        <h3 className="font-headline text-title-lg text-light-on-surface">פילוח הוצאות לפי קטגוריה</h3>
                        {expensesByCategory.length > 0 ? (
                            <div className="flex flex-col gap-gutter-lg">
                                {expensesByCategory.slice(0, 6).map((category, index) => {
                                    const percent = categoryTotal > 0 ? Math.round((category.total / categoryTotal) * 100) : 0;
                                    return (
                                        <div key={category.name} className="flex flex-col gap-gutter-xs">
                                            <div className="flex items-center justify-between gap-gutter-sm">
                                                <span className="font-label text-label-md text-light-on-surface truncate">{category.name}</span>
                                                <span className="font-mono text-mono-md text-light-on-surface tabular-nums shrink-0" dir="ltr">
                                                    {formatMoney(category.total)} ({percent}%)
                                                </span>
                                            </div>
                                            <div className="w-full h-2 rounded-full bg-light-surface-container-low overflow-hidden">
                                                <div className={`h-full rounded-full ${categoryBarColors[Math.min(index, categoryBarColors.length - 1)]}`} style={{ width: `${percent}%` }} />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <EmptyState icon="donut_small" text="אין הוצאות בשנה זו" />
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg">
                    <ChartCard title="הוצאות חודשיות" height={220}>
                        <AreaChart data={expensesDataProcessed} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                            {chartGrid}{xAxis}{moneyYAxis}
                            <Tooltip {...tooltipProps} formatter={(value) => [formatMoney(value), 'הוצאות']} />
                            <Area type="monotone" dataKey="expenses" stroke={CHART.expenses} strokeWidth={2} fill={CHART.expenses} fillOpacity={0.12} />
                        </AreaChart>
                    </ChartCard>
                    <ChartCard title="הוצאות קבועות חודשיות" height={220}>
                        <AreaChart data={fixedExpensesData} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                            {chartGrid}{xAxis}{moneyYAxis}
                            <Tooltip {...tooltipProps} formatter={(value) => [formatMoney(value), 'הוצאות קבועות']} />
                            <Area type="monotone" dataKey="fixedExpenses" stroke={CHART.fixed} strokeWidth={2} fill={CHART.fixed} fillOpacity={0.12} />
                        </AreaChart>
                    </ChartCard>
                    <ChartCard title="הוצאות משתנות חודשיות" height={220}>
                        <AreaChart data={variableExpensesData} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                            {chartGrid}{xAxis}{moneyYAxis}
                            <Tooltip {...tooltipProps} formatter={(value) => [formatMoney(value), 'הוצאות משתנות']} />
                            <Area type="monotone" dataKey="variableExpenses" stroke={CHART.variable} strokeWidth={2} fill={CHART.variable} fillOpacity={0.12} />
                        </AreaChart>
                    </ChartCard>
                </div>

                {/* Fixed expenses by supplier */}
                <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
                    <div className="p-gutter-lg border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
                        <h3 className="font-headline text-title-lg text-light-on-surface">הוצאות קבועות לפי ספק</h3>
                        {fixedExpensesBySupplier.length > 0 && (
                            <span className="px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container text-light-primary font-label text-label-md tabular-nums">
                                {fixedExpensesBySupplier.length} ספקים
                            </span>
                        )}
                    </div>
                    {fixedExpensesBySupplier.length > 0 ? (
                        <>
                            <div className="hidden md:block overflow-x-auto">
                                <table className="w-full text-right border-collapse">
                                    <thead>
                                        <tr className="bg-light-surface-container-low border-b border-light-outline-variant">
                                            <th className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant">ספק</th>
                                            <th className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant">סה"כ שנתי</th>
                                            <th className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant">ממוצע לתשלום</th>
                                            <th className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant">מספר תשלומים</th>
                                            <th className="px-gutter-lg py-gutter-md font-label text-label-md text-light-on-surface-variant w-1/4">חלק יחסי</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-light-outline-variant">
                                        {fixedExpensesBySupplier.map((supplier, index) => (
                                            <tr key={index} className="hover:bg-light-surface-container-low/60">
                                                <td className="px-gutter-lg py-gutter-md font-label text-label-lg text-light-on-surface">{supplier.name}</td>
                                                <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface tabular-nums" dir="ltr" style={{ textAlign: 'right' }}>{formatMoney(supplier.total)}</td>
                                                <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface-variant tabular-nums" dir="ltr" style={{ textAlign: 'right' }}>{formatMoney(supplier.monthlyAverage)}</td>
                                                <td className="px-gutter-lg py-gutter-md font-mono text-mono-md text-light-on-surface-variant tabular-nums">{supplier.count}</td>
                                                <td className="px-gutter-lg py-gutter-md">
                                                    <div className="w-full h-2 rounded-full bg-light-surface-container-low overflow-hidden">
                                                        <div className="h-full rounded-full bg-light-primary" style={{ width: `${maxSupplierTotal > 0 ? (supplier.total / maxSupplierTotal) * 100 : 0}%` }} />
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <ul className="md:hidden divide-y divide-light-outline-variant">
                                {fixedExpensesBySupplier.map((supplier, index) => (
                                    <li key={index} className="p-gutter-md flex flex-col gap-gutter-xs">
                                        <div className="flex items-center justify-between gap-gutter-sm">
                                            <span className="font-label text-label-lg text-light-on-surface truncate">{supplier.name}</span>
                                            <span className="font-mono text-mono-md text-light-on-surface tabular-nums shrink-0" dir="ltr">{formatMoney(supplier.total)}</span>
                                        </div>
                                        <span className="font-label text-label-sm text-light-on-surface-variant">
                                            {supplier.count} תשלומים · ממוצע <span dir="ltr">{formatMoney(supplier.monthlyAverage)}</span>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </>
                    ) : (
                        <EmptyState icon="storefront" text="לא נמצאו הוצאות קבועות עבור שנה זו" />
                    )}
                </section>
            </div>
        );
    };

    const renderNetProfitReport = () => (
        <div className="flex flex-col gap-gutter-lg">
            <SectionTitle icon="account_balance_wallet">יתרה {selectedYear}</SectionTitle>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-sm lg:gap-gutter-lg">
                <KpiCard label='סה"כ יתרה' value={formatMoney(netProfitStats.total)} icon="account_balance_wallet" tone={netProfitStats.total >= 0 ? 'primary' : 'error'} valueDir="ltr" />
                <KpiCard label="ממוצע חודשי" value={formatMoney(netProfitStats.average)} icon="calendar_month" valueDir="ltr" />
                <KpiCard label='סה"כ הכנסות' value={formatMoney(revenueStats.total)} icon="payments" valueDir="ltr" />
                <KpiCard label='סה"כ הוצאות' value={formatMoney(expensesStats.total)} icon="receipt_long" valueDir="ltr" />
                <KpiCard label="צמיחה שנתית" value={formatGrowth(netProfitStats.growth)} icon={netProfitStats.growth >= 0 ? 'trending_up' : 'trending_down'} tone={netProfitStats.growth >= 0 ? 'primary' : 'error'} valueDir="ltr" />
            </div>
            <ChartCard
                title="הכנסות מול הוצאות לפי חודש"
                subtitle={`יתרה שנתית ${formatMoney(netProfitStats.total)}`}
                height={300}
            >
                <BarChart data={netProfitData} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                    {chartGrid}{xAxis}{moneyYAxis}
                    <Tooltip {...tooltipProps} formatter={(value, name) => [formatMoney(value), name]} />
                    <Legend {...legendProps} />
                    <Bar dataKey="revenue" fill={CHART.revenue} name="הכנסות" radius={[3, 3, 0, 0]} maxBarSize={16} />
                    <Bar dataKey="expenses" fill={CHART.expenses} name="הוצאות" radius={[3, 3, 0, 0]} maxBarSize={16} />
                </BarChart>
            </ChartCard>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
                <ChartCard title="מגמת יתרה">
                    <LineChart data={netProfitData} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                        {chartGrid}{xAxis}{moneyYAxis}
                        <Tooltip {...tooltipProps} formatter={(value) => [formatMoney(value), 'יתרה']} />
                        <Line type="monotone" dataKey="netProfit" stroke={CHART.net} strokeWidth={2} dot={{ fill: CHART.net, r: 3 }} activeDot={{ r: 5 }} />
                    </LineChart>
                </ChartCard>
                <ChartCard title="יתרה חודשית">
                    <AreaChart data={netProfitData} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                        {chartGrid}{xAxis}{moneyYAxis}
                        <Tooltip {...tooltipProps} formatter={(value) => [formatMoney(value), 'יתרה']} />
                        <Area type="monotone" dataKey="netProfit" stroke={CHART.net} strokeWidth={2} fill={CHART.net} fillOpacity={0.12} />
                    </AreaChart>
                </ChartCard>
            </div>
        </div>
    );

    const renderTasksReport = () => (
        <div className="flex flex-col gap-gutter-lg">
            <SectionTitle icon="checklist">דוח משימות {selectedYear}</SectionTitle>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm lg:gap-gutter-lg">
                <KpiCard label='סה"כ משימות' value={tasksStats.total} icon="assignment" />
                <KpiCard label="הושלמו" value={tasksDataProcessed.reduce((sum, item) => sum + item.completed, 0)} icon="task_alt" tone="primary" />
                <KpiCard label="בטיפול" value={tasksDataProcessed.reduce((sum, item) => sum + item.inProgress, 0)} icon="pending" tone="secondary" />
                <KpiCard label="ממתינות" value={tasksDataProcessed.reduce((sum, item) => sum + item.pending, 0)} icon="radio_button_unchecked" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
                <ChartCard title="משימות לפי חודש וסטטוס">
                    <BarChart data={tasksDataProcessed} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                        {chartGrid}{xAxis}{countYAxis}
                        <Tooltip {...tooltipProps} />
                        <Legend {...legendProps} />
                        <Bar dataKey="completed" stackId="a" fill={CHART.completed} name="הושלמו" maxBarSize={28} />
                        <Bar dataKey="inProgress" stackId="a" fill={CHART.inProgress} name="בטיפול" maxBarSize={28} />
                        <Bar dataKey="pending" stackId="a" fill={CHART.pending} name="ממתינות" radius={[3, 3, 0, 0]} maxBarSize={28} />
                    </BarChart>
                </ChartCard>
                <ChartCard title='סה"כ משימות חודשיות'>
                    <LineChart data={tasksDataProcessed} margin={{ top: 8, right: 0, left: 0, bottom: 0 }}>
                        {chartGrid}{xAxis}{countYAxis}
                        <Tooltip {...tooltipProps} formatter={(value) => [value, 'משימות']} />
                        <Line type="monotone" dataKey="total" stroke={CHART.revenue} strokeWidth={2} dot={{ fill: CHART.revenue, r: 3 }} activeDot={{ r: 5 }} />
                    </LineChart>
                </ChartCard>
            </div>
        </div>
    );

    const REPORT_TABS = [
        { key: 'revenue', label: 'הכנסות', icon: 'trending_up' },
        { key: 'expenses', label: 'הוצאות', icon: 'receipt_long' },
        { key: 'netProfit', label: 'יתרה', icon: 'account_balance_wallet' },
        { key: 'tasks', label: 'משימות', icon: 'checklist' }
    ];

    return (
        <div className="tw flex flex-col gap-gutter-lg lg:gap-gutter-xl text-light-on-surface font-body" dir="rtl">
            {/* Title & period controls */}
            <div className="flex flex-wrap items-center justify-between gap-gutter-lg">
                <div className="flex flex-col gap-gutter-xs">
                    <h1 className="font-headline text-headline-md lg:text-headline-lg text-light-on-surface">דוחות וניתוחים</h1>
                    <p className="font-body text-body-md text-light-on-surface-variant">סיכום הכנסות, הוצאות, יתרה ומשימות לשנת {selectedYear}</p>
                </div>
                <div className="flex items-center gap-gutter-sm">
                    <span className="font-label text-label-lg text-light-on-surface-variant">שנה:</span>
                    <SearchableSelect
                        value={selectedYear}
                        onChange={(e) => setSelectedYear(parseInt(e.target.value))}
                        aria-label="שנה"
                        className="w-[110px]"
                        mono
                        searchPlaceholder="חיפוש שנה..."
                    >
                        {availableYears.map(year => (
                            <option key={year} value={year}>{year}</option>
                        ))}
                    </SearchableSelect>
                </div>
            </div>

            {/* Year KPIs */}
            <section aria-label="סיכום שנתי" className="hidden md:grid grid-cols-3 gap-gutter-lg items-stretch">
                <KpiCard label={`סה"כ הכנסות (${selectedYear})`} value={formatMoney(revenueStats.total)} icon="trending_up" tone="primary" valueDir="ltr" sub={`ממוצע חודשי ${formatMoney(revenueStats.average)}`} />
                <KpiCard label={`סה"כ הוצאות (${selectedYear})`} value={formatMoney(expensesStats.total)} icon="receipt_long" valueDir="ltr" sub={`ממוצע חודשי ${formatMoney(expensesStats.average)}`} />
                <KpiCard label="יתרה שנתית" value={formatMoney(netProfitStats.total)} icon="account_balance_wallet" tone={netProfitStats.total >= 0 ? 'primary' : 'error'} valueDir="ltr" sub={`${tasksDataProcessed.reduce((sum, item) => sum + item.completed, 0)} מתוך ${tasksStats.total} משימות הושלמו`} />
            </section>
            <section aria-label="סיכום שנתי" className="grid md:hidden grid-cols-3 gap-gutter-sm">
                {[
                    ['הכנסות', formatCompact(revenueStats.total), 'text-light-primary'],
                    ['הוצאות', formatCompact(expensesStats.total), 'text-light-on-surface'],
                    ['יתרה', formatCompact(netProfitStats.total), netProfitStats.total >= 0 ? 'text-light-primary' : 'text-light-error']
                ].map(([label, value, color]) => (
                    <div key={label} className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs min-w-0">
                        <span className="font-label text-label-sm text-light-on-surface-variant">{label}</span>
                        <span className={`font-headline text-title-md tabular-nums truncate ${color}`} dir="ltr" style={{ textAlign: 'right' }}>{value}</span>
                    </div>
                ))}
            </section>

            {/* Report tabs */}
            <div role="tablist" aria-label="סוג דוח" className="flex items-center gap-gutter-xs p-gutter-xs rounded-md bg-light-surface-container border border-light-outline-variant overflow-x-auto self-stretch md:self-start">
                {REPORT_TABS.map(tab => {
                    const active = activeReport === tab.key;
                    return (
                        <button
                            key={tab.key}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setActiveReport(tab.key)}
                            className={`flex-1 md:flex-none shrink-0 inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded font-label text-label-lg transition-colors duration-state-change ${
                                active ? 'bg-light-primary text-light-on-primary' : 'text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-lowest'
                            }`}
                        >
                            <Icon name={tab.icon} className="text-[18px]" />
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {/* Loading State */}
            {isLoading && (
                <div role="status" className="flex flex-col items-center justify-center gap-gutter-md py-section rounded-md border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant">
                    <Spinner />
                    <p className="font-label text-label-lg">טוען נתוני דוחות...</p>
                </div>
            )}

            {/* Report Content */}
            {!isLoading && (
                <div role="tabpanel">
                    {activeReport === 'revenue' && renderRevenueReport()}
                    {activeReport === 'expenses' && renderExpensesReport()}
                    {activeReport === 'netProfit' && renderNetProfitReport()}
                    {activeReport === 'tasks' && renderTasksReport()}
                </div>
            )}
        </div>
    );
};

export default Reports;
