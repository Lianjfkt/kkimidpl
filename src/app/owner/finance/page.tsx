'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Navigation from '@/components/Navigation';
import { supabase } from '@/lib/supabaseClient';
import { Student, Fee, FinanceTransaction, StudentAttendance } from '@/lib/mockData';
import { OFFICIAL_BELTS, getBeltStyle } from '@/lib/constants/belts';
import {
  MONTH_NAMES,
  formatWhatsAppNumber,
  generateWhatsAppMessage,
  generateWhatsAppUrl,
  calculateStudentArrears,
  generateUnpaidBillingCsv,
  getMonthsInRange,
  getDateRangeBounds,
  calculateStudentAttendanceStats,
  calculateStudentRangeBilling,
  generateIntegratedBillingCsv,
  AttendanceStats,
  StudentRangeBillingInfo,
} from '@/lib/billingUtils';
import { exportToExcel, exportToCSV } from '@/lib/exportUtils';
import { DEFAULT_DOJO_SETTINGS, DojoSettings, fetchDojoSettings, getLocalDateString } from '@/lib/dojoSettings';

function M3Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)' }} onClick={onClose}>
      <div className="w-full max-w-lg rounded-3xl animate-fade-in"
        style={{
          background: 'var(--neu-surface-high)',
          padding: '24px',
          boxShadow: 'var(--neu-shadow-flat-lg), 0 20px 48px rgba(0,0,0,0.5)',
          border: '1px solid var(--neu-border)',
        }}
        onClick={(e) => e.stopPropagation()}>
        <h3 className="text-xl font-bold mb-5" style={{ color: 'var(--md-sys-color-on-surface)' }}>{title}</h3>
        {children}
      </div>
    </div>
  );
}

interface ToastNotification {
  id: string;
  type: 'success' | 'info' | 'warning' | 'error';
  title: string;
  message: string;
  icon?: string;
}

const inputClass = 'w-full px-4 py-2.5 rounded-2xl text-sm outline-none transition-all duration-200';
const neuInputStyle: React.CSSProperties = {
  background: 'var(--neu-surface-low)',
  boxShadow: 'var(--neu-shadow-pressed-sm)',
  border: '1px solid var(--neu-border)',
  color: 'var(--md-sys-color-on-surface)',
};
const labelClass = 'block text-xs font-semibold mb-1.5';
const fieldWrap = 'flex flex-col';

const months = MONTH_NAMES;
const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];

function getBeltBadge(beltName?: string) {
  return getBeltStyle(beltName);
}

export default function OwnerFinance() {
  const [activeTab, setActiveTab] = useState<'kas' | 'penagihan' | 'analytics'>('kas');
  const [students, setStudents] = useState<Student[]>([]);
  const [fees, setFees] = useState<Fee[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [attendance, setAttendance] = useState<StudentAttendance[]>([]);
  const [loading, setLoading] = useState(true);

  // Toast System State
  const [toasts, setToasts] = useState<ToastNotification[]>([]);

  const showToast = (title: string, message: string, type: 'success' | 'info' | 'warning' | 'error' = 'success', icon?: string) => {
    const id = `toast-${Date.now()}-${Math.random()}`;
    const defaultIcon = type === 'success' ? '✓' : type === 'error' ? '✕' : type === 'warning' ? '⚠️' : 'ℹ️';
    const newToast: ToastNotification = { id, title, message, type, icon: icon || defaultIcon };
    setToasts((prev) => [...prev, newToast]);

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Transactions CRUD state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<FinanceTransaction | null>(null);
  const [txType, setTxType] = useState<'pemasukan' | 'pengeluaran'>('pemasukan');
  const [txCategory, setTxCategory] = useState('iuran');
  const [txAmount, setTxAmount] = useState(0);
  const [txDate, setTxDate] = useState(new Date().toISOString().split('T')[0]);
  const [txDescription, setTxDescription] = useState('');

  // Transactions sorting & filtering
  const [sortTxField, setSortTxField] = useState<'transaction_date' | 'amount' | 'type'>('transaction_date');
  const [sortTxOrder, setSortTxOrder] = useState<'asc' | 'desc'>('desc');
  const [txFilterCategory, setTxFilterCategory] = useState<string>('all');
  const [txFilterType, setTxFilterType] = useState<'all' | 'pemasukan' | 'pengeluaran'>('all');
  const [txSearch, setTxSearch] = useState<string>('');

  const handleTxSort = (field: 'transaction_date' | 'amount' | 'type') => {
    if (sortTxField === field) {
      setSortTxOrder(sortTxOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortTxField(field);
      setSortTxOrder('desc');
    }
  };

  // -------------------------------------------------------------
  // Penagihan & Tunggakan Filter & Actions State
  // -------------------------------------------------------------
  const now = new Date();
  const [billingStartMonth, setBillingStartMonth] = useState(now.getMonth() + 1);
  const [billingStartYear, setBillingStartYear] = useState(now.getFullYear());
  const [billingEndMonth, setBillingEndMonth] = useState(now.getMonth() + 1);
  const [billingEndYear, setBillingEndYear] = useState(now.getFullYear());
  const [billingSearch, setBillingSearch] = useState('');
  const [billingBeltFilter, setBillingBeltFilter] = useState('');
  const [billingStatusFilter, setBillingStatusFilter] = useState<'all' | 'belum_lunas' | 'lunas'>('belum_lunas');
  const [copiedStudentId, setCopiedStudentId] = useState<string | null>(null);

  // Quick Pay Modal State
  const [quickPayOpen, setQuickPayOpen] = useState(false);
  const [quickPayStudent, setQuickPayStudent] = useState<Student | null>(null);
  const [quickPayFee, setQuickPayFee] = useState<Fee | null>(null);
  const [quickPayMonth, setQuickPayMonth] = useState<number>(now.getMonth() + 1);
  const [quickPayYear, setQuickPayYear] = useState<number>(now.getFullYear());
  const [quickPayAmount, setQuickPayAmount] = useState(20000);
  const [quickPayMethod, setQuickPayMethod] = useState<'transfer' | 'tunai' | 'qris'>('transfer');
  const [quickPayDate, setQuickPayDate] = useState(new Date().toISOString().split('T')[0]);
  const [quickPayNotes, setQuickPayNotes] = useState('');
  const [quickPayMsg, setQuickPayMsg] = useState('');

  // Analytics Year Selector State
  const [analyticsYear, setAnalyticsYear] = useState<number>(new Date().getFullYear());

  const loadData = async () => {
    setLoading(true);
    const [studRes, feesRes, txRes, attRes] = await Promise.all([
      supabase.from('students').select('*'),
      supabase.from('fees').select('*'),
      supabase.from('finance_transactions').select('*'),
      supabase.from('attendance_students').select('*'),
    ]);
    if (studRes.data) setStudents(studRes.data);
    if (feesRes.data) setFees(feesRes.data);
    if (txRes.data) setTransactions(txRes.data);
    if (attRes.data) setAttendance(attRes.data);
    setLoading(false);
  };

  useEffect(() => { loadData(); }, []);

  const openAddTxModal = () => {
    setEditingTx(null);
    setTxType('pemasukan');
    setTxCategory('iuran');
    setTxAmount(0);
    setTxDate(new Date().toISOString().split('T')[0]);
    setTxDescription('');
    setIsModalOpen(true);
  };

  const openEditTxModal = (tx: FinanceTransaction) => {
    setEditingTx(tx);
    setTxType(tx.type as 'pemasukan' | 'pengeluaran');
    setTxCategory(tx.category);
    setTxAmount(Number(tx.amount));
    setTxDate(tx.transaction_date);
    setTxDescription(tx.description);
    setIsModalOpen(true);
  };

  const handleTxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { data: userData } = await supabase.auth.getUser();
    const txData = {
      type: txType,
      category: txCategory,
      amount: Number(txAmount),
      transaction_date: txDate,
      description: txDescription,
      created_by: userData?.user?.id || null,
    };

    if (editingTx) {
      const { error } = await supabase.from('finance_transactions').eq('id', editingTx.id).update(txData);
      if (error) {
        showToast('Gagal Memperbarui Transaksi', error.message, 'error', '✕');
        return;
      }
      showToast(
        'Transaksi Diperbarui',
        `Perubahan transaksi "${txDescription}" (Rp ${Number(txAmount).toLocaleString('id-ID')}) berhasil disimpan.`,
        'success',
        '✏️'
      );
    } else {
      const { error } = await supabase.from('finance_transactions').insert(txData);
      if (error) {
        showToast('Gagal Menambah Transaksi', error.message, 'error', '✕');
        return;
      }
      showToast(
        'Transaksi Berhasil Dicatat',
        `${txType === 'pemasukan' ? 'Pemasukan (+)' : 'Pengeluaran (-)'} sebesar Rp ${Number(txAmount).toLocaleString('id-ID')} (${txCategory}) telah masuk jurnal kas.`,
        'success',
        '💰'
      );
    }

    setIsModalOpen(false);
    setTxAmount(0); setTxDescription('');
    setEditingTx(null);
    loadData();
  };

  const [dojoSettings, setDojoSettings] = useState<DojoSettings>(DEFAULT_DOJO_SETTINGS);

  useEffect(() => {
    fetchDojoSettings().then(setDojoSettings);
  }, []);

  const handleVerifyPaymentProof = async (fee: Fee) => {
    const student = students.find((s) => s.id === fee.student_id);
    const todayStr = getLocalDateString();
    const { error } = await supabase
      .from('fees')
      .eq('id', fee.id)
      .update({ status: 'lunas', paid_date: todayStr, payment_method: 'transfer' });

    if (error) {
      showToast('Gagal Verifikasi', error.message, 'error', '✕');
      return;
    }

    await supabase.from('finance_transactions').insert({
      type: 'pemasukan',
      category: 'iuran',
      amount: Number(fee.amount) || dojoSettings.default_monthly_fee,
      transaction_date: todayStr,
      description: `Iuran ${MONTH_NAMES[fee.period_month - 1] || fee.period_month} ${fee.period_year} - ${student?.full_name || 'Siswa'} (Verifikasi Transfer)`,
      created_by: 'Owner',
    });

    if (student?.parent_id) {
      await supabase.from('notifications').insert({
        user_id: student.parent_id,
        title: 'Pembayaran Iuran Diverifikasi',
        message: `Pembayaran iuran ${student.full_name} periode ${MONTH_NAMES[fee.period_month - 1]} ${fee.period_year} telah diverifikasi & dinyatakan LUNAS.`,
        type: 'iuran',
        is_read: false,
      });
    }

    showToast('Iuran Diverifikasi', `Pembayaran ${student?.full_name || 'siswa'} dinyatakan LUNAS.`, 'success', '✅');
    loadData();
  };

  const handleDeleteTx = async (txId: string) => {
    if (confirm('Apakah Anda yakin ingin menghapus transaksi kas ini?')) {
      const { error } = await supabase.from('finance_transactions').eq('id', txId).delete();
      if (error) {
        showToast('Gagal Menghapus Transaksi', error.message, 'error', '✕');
        return;
      }
      showToast(
        'Transaksi Kas Dihapus',
        'Catatan transaksi telah dihapus dari pembukuan dojo.',
        'info',
        '🗑️'
      );
      loadData();
    }
  };

  // -------------------------------------------------------------
  // Quick Pay Modal Handler (Penagihan Tab)
  // -------------------------------------------------------------
  const openQuickPay = (student: Student, defaultFee?: Fee, defaultMonth?: number, defaultYear?: number) => {
    setQuickPayStudent(student);
    const m = defaultMonth || billingEndMonth;
    const y = defaultYear || billingEndYear;
    setQuickPayMonth(m);
    setQuickPayYear(y);

    // Find existing fee for this student and target period if available
    const matchedFee = defaultFee || fees.find(
      (f) => f.student_id === student.id && Number(f.period_month) === Number(m) && Number(f.period_year) === Number(y)
    ) || null;

    setQuickPayFee(matchedFee);
    setQuickPayAmount(matchedFee ? Number(matchedFee.amount) : 20000);
    setQuickPayMethod('transfer');
    setQuickPayDate(new Date().toISOString().split('T')[0]);
    setQuickPayNotes('');
    setQuickPayMsg('');
    setQuickPayOpen(true);
  };

  const handleQuickPaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickPayStudent) return;

    try {
      const { data: userData } = await supabase.auth.getUser();
      const currentUserId = userData?.user?.id || null;

      // Find if fee row already exists for this student & selected target period
      const existingFee = fees.find(
        (f) => f.student_id === quickPayStudent.id && Number(f.period_month) === Number(quickPayMonth) && Number(f.period_year) === Number(quickPayYear)
      );

      if (existingFee) {
        // Update existing fee record to lunas
        const { error: updateErr } = await supabase.from('fees').eq('id', existingFee.id).update({
          status: 'lunas',
          amount: Number(quickPayAmount),
          paid_date: quickPayDate,
          payment_method: quickPayMethod,
          notes: quickPayNotes || existingFee.notes || 'Pelunasan via menu penagihan',
        });
        if (updateErr) throw new Error(updateErr.message);

        // Optimistically update local fees
        setFees((prev) =>
          prev.map((f) =>
            f.id === existingFee.id
              ? {
                  ...f,
                  status: 'lunas',
                  amount: Number(quickPayAmount),
                  paid_date: quickPayDate,
                  payment_method: quickPayMethod,
                  notes: quickPayNotes || existingFee.notes || 'Pelunasan via menu penagihan',
                }
              : f
          )
        );
      } else {
        // Insert new fee as lunas (DO NOT pass custom string ID, let Supabase generate UUID)
        const { error: insertErr } = await supabase.from('fees').insert({
          student_id: quickPayStudent.id,
          period_month: Number(quickPayMonth),
          period_year: Number(quickPayYear),
          amount: Number(quickPayAmount),
          status: 'lunas',
          paid_date: quickPayDate,
          payment_method: quickPayMethod,
          notes: quickPayNotes || 'Pelunasan langsung via menu penagihan',
        });

        if (insertErr) throw new Error(insertErr.message);

        // Optimistically update local fees
        setFees((prev) => {
          const filtered = prev.filter(
            (f) => !(f.student_id === quickPayStudent.id && Number(f.period_month) === Number(quickPayMonth) && Number(f.period_year) === Number(quickPayYear))
          );
          const newFee: Fee = {
            id: `temp-${Date.now()}`,
            student_id: quickPayStudent.id,
            period_month: Number(quickPayMonth),
            period_year: Number(quickPayYear),
            amount: Number(quickPayAmount),
            status: 'lunas',
            paid_date: quickPayDate,
            payment_method: quickPayMethod,
            notes: quickPayNotes || 'Pelunasan langsung via menu penagihan',
          };
          return [...filtered, newFee];
        });
      }

      // Record in finance_transactions (DO NOT pass custom string ID)
      await supabase.from('finance_transactions').insert({
        type: 'pemasukan',
        category: 'iuran',
        amount: Number(quickPayAmount),
        transaction_date: quickPayDate,
        description: `Iuran Bulan ${months[quickPayMonth - 1]} ${quickPayYear} - ${quickPayStudent.full_name} (${quickPayMethod.toUpperCase()})`,
        created_by: currentUserId,
      });

      // Notify Parent if parent_id exists
      if (quickPayStudent.parent_id) {
        await supabase.from('notifications').insert({
          user_id: quickPayStudent.parent_id,
          title: 'Iuran Berhasil Dilunasi',
          message: `Pembayaran iuran bulanan Rp ${Number(quickPayAmount).toLocaleString('id-ID')} periode ${months[quickPayMonth - 1]} ${quickPayYear} untuk ${quickPayStudent.full_name} telah kami terima. Terima kasih!`,
          type: 'iuran',
          is_read: false,
        });
      }

      showToast(
        'Iuran Berhasil Dilunasi!',
        `Pelunasan Rp ${Number(quickPayAmount).toLocaleString('id-ID')} untuk ${quickPayStudent.full_name} (${months[quickPayMonth - 1]} ${quickPayYear}) via ${quickPayMethod.toUpperCase()} sukses dicatat ke kas.`,
        'success',
        '🥋'
      );

      setQuickPayOpen(false);
      // Reload full database to ensure complete sync
      loadData();
    } catch (err: any) {
      setQuickPayMsg(err?.message || 'Gagal memproses pelunasan.');
      showToast('Gagal Memproses Pelunasan', err?.message || 'Terjadi kesalahan sistem.', 'error', '✕');
    }
  };

  // WhatsApp Message Handlers
  const handleSendWhatsApp = (
    student: Student,
    rangeBilling: StudentRangeBillingInfo,
    attendanceStats: AttendanceStats
  ) => {
    const message = generateWhatsAppMessage({
      studentName: student.full_name,
      parentName: student.parent_name,
      belt: student.current_belt,
      startMonthName: months[billingStartMonth - 1],
      startYear: billingStartYear,
      endMonthName: months[billingEndMonth - 1],
      endYear: billingEndYear,
      attendanceStats: attendanceStats,
      unpaidMonthsCount: rangeBilling.unpaidCount,
      totalArrearsAmount: rangeBilling.totalUnpaidAmount,
      unpaidMonthDetails: rangeBilling.unpaidMonthDetails,
      isRangeFullyPaid: rangeBilling.isRangeFullyPaid,
      isBeforeJoinEntirely: rangeBilling.isBeforeJoinEntirely,
      joinDate: student.join_date,
    });

    const url = generateWhatsAppUrl(student.phone, message);
    window.open(url, '_blank');

    showToast(
      'Membuka WhatsApp Tagihan',
      `Format pesan rekap absensi & penagihan untuk ananda ${student.full_name} telah disiapkan dan dikirim ke WhatsApp.`,
      'info',
      '📱'
    );
  };

  const handleCopyWhatsAppText = async (
    student: Student,
    rangeBilling: StudentRangeBillingInfo,
    attendanceStats: AttendanceStats
  ) => {
    const message = generateWhatsAppMessage({
      studentName: student.full_name,
      parentName: student.parent_name,
      belt: student.current_belt,
      startMonthName: months[billingStartMonth - 1],
      startYear: billingStartYear,
      endMonthName: months[billingEndMonth - 1],
      endYear: billingEndYear,
      attendanceStats: attendanceStats,
      unpaidMonthsCount: rangeBilling.unpaidCount,
      totalArrearsAmount: rangeBilling.totalUnpaidAmount,
      unpaidMonthDetails: rangeBilling.unpaidMonthDetails,
      isRangeFullyPaid: rangeBilling.isRangeFullyPaid,
      isBeforeJoinEntirely: rangeBilling.isBeforeJoinEntirely,
      joinDate: student.join_date,
    });

    try {
      await navigator.clipboard.writeText(message);
      setCopiedStudentId(student.id);
      setTimeout(() => {
        setCopiedStudentId(null);
      }, 2500);

      showToast(
        'Pesan Tagihan Disalin!',
        `Teks rekap absensi & tagihan lengkap untuk ananda ${student.full_name} berhasil disalin ke clipboard.`,
        'success',
        '📋'
      );
    } catch {
      showToast('Gagal Menyalin', 'Izin clipboard ditolak oleh peramban.', 'error', '✕');
    }
  };

  const handleSetPreset = (preset: 'thisMonth' | 'last3Months' | 'thisYear') => {
    const curNow = new Date();
    const curM = curNow.getMonth() + 1;
    const curY = curNow.getFullYear();
    if (preset === 'thisMonth') {
      setBillingStartMonth(curM);
      setBillingStartYear(curY);
      setBillingEndMonth(curM);
      setBillingEndYear(curY);
      showToast('Periode Diatur', `Menampilkan tagihan bulan ${months[curM - 1]} ${curY}`, 'info', '📅');
    } else if (preset === 'last3Months') {
      let sM = curM - 2;
      let sY = curY;
      if (sM < 1) {
        sM += 12;
        sY -= 1;
      }
      setBillingStartMonth(sM);
      setBillingStartYear(sY);
      setBillingEndMonth(curM);
      setBillingEndYear(curY);
      showToast('Periode Diatur', `Menampilkan tagihan 3 bulan (${months[sM - 1]} ${sY} - ${months[curM - 1]} ${curY})`, 'info', '📅');
    } else if (preset === 'thisYear') {
      setBillingStartMonth(1);
      setBillingStartYear(curY);
      setBillingEndMonth(12);
      setBillingEndYear(curY);
      showToast('Periode Diatur', `Menampilkan tagihan tahun ${curY} (Jan - Des)`, 'info', '📅');
    }
  };

  // -------------------------------------------------------------
  // Computed Data & Billing Analysis
  // -------------------------------------------------------------
  const iuranIncome = fees.filter((f) => f.status === 'lunas').reduce((s, f) => s + Number(f.amount), 0);
  const otherIncome = transactions.filter((t) => t.type === 'pemasukan' && t.category !== 'iuran').reduce((s, t) => s + Number(t.amount), 0);
  const totalIncome = iuranIncome + otherIncome;
  const totalExpense = transactions.filter((t) => t.type === 'pengeluaran').reduce((s, t) => s + Number(t.amount), 0);
  const netProfit = totalIncome - totalExpense;

  // Filtered & Sorted Transactions for Tab 1
  const filteredTransactions = transactions.filter((t) => {
    if (txFilterType !== 'all' && t.type !== txFilterType) return false;
    if (txFilterCategory !== 'all' && t.category !== txFilterCategory) return false;
    if (txSearch.trim()) {
      const q = txSearch.toLowerCase();
      const matchDesc = t.description?.toLowerCase().includes(q);
      const matchCat = t.category?.toLowerCase().includes(q);
      if (!matchDesc && !matchCat) return false;
    }
    return true;
  });

  const sortedTransactions = [...filteredTransactions].sort((a, b) => {
    let aVal: any = a[sortTxField];
    let bVal: any = b[sortTxField];
    if (sortTxField === 'amount') {
      aVal = Number(aVal);
      bVal = Number(bVal);
    }
    if (aVal < bVal) return sortTxOrder === 'asc' ? -1 : 1;
    if (aVal > bVal) return sortTxOrder === 'asc' ? 1 : -1;
    return 0;
  });

  // 6-Month Cash Flow Chart Data
  const chartMonths = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setMonth(d.getMonth() - (5 - i));
    return { month: d.getMonth() + 1, year: d.getFullYear(), label: monthsShort[d.getMonth()] };
  });
  const chartData = chartMonths.map((cm) => {
    const monthFees = fees.filter((f) => f.status === 'lunas' && f.period_month === cm.month && f.period_year === cm.year);
    const monthFeeIncome = monthFees.reduce((s, f) => s + Number(f.amount), 0);
    const monthOtherIncome = transactions
      .filter((t) => t.type === 'pemasukan' && t.category !== 'iuran' && new Date(t.transaction_date).getMonth() + 1 === cm.month && new Date(t.transaction_date).getFullYear() === cm.year)
      .reduce((s, t) => s + Number(t.amount), 0);
    const monthExpense = transactions
      .filter((t) => t.type === 'pengeluaran' && new Date(t.transaction_date).getMonth() + 1 === cm.month && new Date(t.transaction_date).getFullYear() === cm.year)
      .reduce((s, t) => s + Number(t.amount), 0);

    return {
      ...cm,
      income: monthFeeIncome + monthOtherIncome,
      expense: monthExpense,
      net: (monthFeeIncome + monthOtherIncome) - monthExpense,
    };
  });
  const chartMax = Math.max(...chartData.flatMap((d) => [d.income, d.expense]), 1);

  // Months range & date bounds for selected period
  const billingMonthsRange = useMemo(() => {
    return getMonthsInRange(billingStartMonth, billingStartYear, billingEndMonth, billingEndYear);
  }, [billingStartMonth, billingStartYear, billingEndMonth, billingEndYear]);

  const { startDate: billingStartDate, endDate: billingEndDate } = useMemo(() => {
    return getDateRangeBounds(billingStartMonth, billingStartYear, billingEndMonth, billingEndYear);
  }, [billingStartMonth, billingStartYear, billingEndMonth, billingEndYear]);

  const billingPeriodLabel = useMemo(() => {
    if (billingStartMonth === billingEndMonth && billingStartYear === billingEndYear) {
      return `${months[billingStartMonth - 1]} ${billingStartYear}`;
    }
    return `${months[billingStartMonth - 1]} ${billingStartYear} - ${months[billingEndMonth - 1]} ${billingEndYear}`;
  }, [billingStartMonth, billingStartYear, billingEndMonth, billingEndYear]);

  // Active students billing & attendance aggregation
  const activeStudents = students.filter((s) => s.status === 'active');
  const studentBillingList = useMemo(() => {
    return activeStudents.map((student) => {
      const rangeBilling = calculateStudentRangeBilling(student.id, fees, billingMonthsRange, dojoSettings.default_monthly_fee || 20000, student.join_date);
      const attendanceStats = calculateStudentAttendanceStats(student.id, attendance, billingStartDate, billingEndDate);
      return {
        student,
        rangeBilling,
        attendanceStats,
        isPaid: rangeBilling.isRangeFullyPaid,
      };
    });
  }, [activeStudents, fees, attendance, billingMonthsRange, billingStartDate, billingEndDate]);

  // KPI Calculations for selected billing period
  const totalActive = activeStudents.length;
  const totalPaidSelectedRange = studentBillingList.filter((d) => d.isPaid).length;
  const totalUnpaidSelectedRange = studentBillingList.filter((d) => !d.isPaid).length;
  const billingComplianceRate = totalActive > 0 ? Math.round((totalPaidSelectedRange / totalActive) * 100) : 100;
  const totalUnpaidNominalSelectedRange = studentBillingList.reduce((sum, d) => sum + d.rangeBilling.totalUnpaidAmount, 0);
  const avgAttendanceRate = totalActive > 0
    ? Math.round(studentBillingList.reduce((sum, d) => sum + d.attendanceStats.attendancePct, 0) / totalActive)
    : 0;
  const multiMonthArrearsCount = studentBillingList.filter((d) => d.rangeBilling.unpaidCount > 1).length;

  // Filtered list for display in Penagihan Table
  const filteredBillingList = studentBillingList.filter((item) => {
    if (billingSearch.trim()) {
      const q = billingSearch.toLowerCase();
      const matchName = item.student.full_name?.toLowerCase().includes(q);
      const matchParent = item.student.parent_name?.toLowerCase().includes(q);
      const matchPhone = item.student.phone?.toLowerCase().includes(q);
      if (!matchName && !matchParent && !matchPhone) return false;
    }
    if (billingBeltFilter && !item.student.current_belt?.toLowerCase().includes(billingBeltFilter.toLowerCase())) {
      return false;
    }
    if (billingStatusFilter === 'belum_lunas' && item.isPaid) return false;
    if (billingStatusFilter === 'lunas' && !item.isPaid) return false;
    return true;
  });

  // Export handlers for Penagihan Tab
  const handleExportBilling = (format: 'xlsx' | 'csv' = 'xlsx') => {
    const headers = [
      'Nama Siswa',
      'Sabuk',
      'Nama Orang Tua / Wali',
      'No. WA / Telp',
      'Total Sesi',
      'Hadir',
      'Izin',
      'Sakit',
      'Alpha',
      'Kehadiran (%)',
      'Status Tagihan',
      'Rincian Bulan Tertunggak',
      'Total Tagihan (Rp)',
    ];

    const rows = filteredBillingList.map((item) => [
      item.student.full_name,
      item.student.current_belt || 'Putih',
      item.student.parent_name || '-',
      item.student.phone || '-',
      item.attendanceStats.totalSessions,
      item.attendanceStats.hadir,
      item.attendanceStats.izin,
      item.attendanceStats.sakit,
      item.attendanceStats.alpha,
      `${item.attendanceStats.attendancePct}%`,
      item.isPaid ? 'Lunas' : 'Belum Lunas',
      item.rangeBilling.unpaidMonthDetails.join('; ') || '-',
      item.rangeBilling.totalUnpaidAmount,
    ]);

    const fileSuffix =
      billingStartMonth === billingEndMonth && billingStartYear === billingEndYear
        ? `${months[billingStartMonth - 1]}_${billingStartYear}`
        : `${months[billingStartMonth - 1]}_${billingStartYear}_sd_${months[billingEndMonth - 1]}_${billingEndYear}`;
    const fileName = `Rekap_Tagihan_Absensi_Dojo_${fileSuffix}`;

    if (format === 'xlsx') {
      exportToExcel({
        fileName,
        sheetName: 'Tagihan & Absensi',
        headers,
        rows,
        colWidths: [24, 14, 20, 16, 12, 10, 10, 10, 10, 14, 16, 26, 18],
      });
    } else {
      exportToCSV({ fileName, headers, rows });
    }

    showToast(
      `Ekspor ${format.toUpperCase()} Berhasil`,
      `File rekap tagihan & absensi (${rows.length} siswa) berhasil diunduh.`,
      'success',
      '📥'
    );
  };

  const handleExportKas = (format: 'xlsx' | 'csv' = 'xlsx') => {
    const headers = ['Tanggal', 'Tipe Transaksi', 'Kategori', 'Keterangan', 'Nominal (Rp)'];
    const rows = sortedTransactions.map((t) => [
      t.transaction_date,
      t.type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran',
      t.category,
      t.description || '-',
      Number(t.amount) || 0,
    ]);

    const fileName = `transaksi-kas-dojo-${new Date().toISOString().split('T')[0]}`;
    if (format === 'xlsx') {
      exportToExcel({
        fileName,
        sheetName: 'Jurnal Kas',
        headers,
        rows,
        colWidths: [14, 16, 18, 36, 18],
      });
    } else {
      exportToCSV({ fileName, headers, rows });
    }

    showToast(
      `Ekspor Kas ${format.toUpperCase()} Berhasil`,
      `Jurnal transaksi kas dojo (${rows.length} baris) berhasil diunduh.`,
      'success',
      '📊'
    );
  };

  // -------------------------------------------------------------
  // Analytics & Tren Detailed Calculations (Real Dynamic Data)
  // -------------------------------------------------------------
  const yearlyAnalyticsMonths = Array.from({ length: 12 }, (_, i) => {
    const monthNum = i + 1;
    const monthFees = fees.filter((f) => f.status === 'lunas' && f.period_month === monthNum && f.period_year === analyticsYear);
    const feeIncome = monthFees.reduce((s, f) => s + Number(f.amount), 0);

    const otherInc = transactions
      .filter((t) => t.type === 'pemasukan' && t.category !== 'iuran' && new Date(t.transaction_date).getMonth() + 1 === monthNum && new Date(t.transaction_date).getFullYear() === analyticsYear)
      .reduce((s, t) => s + Number(t.amount), 0);

    const expense = transactions
      .filter((t) => t.type === 'pengeluaran' && new Date(t.transaction_date).getMonth() + 1 === monthNum && new Date(t.transaction_date).getFullYear() === analyticsYear)
      .reduce((s, t) => s + Number(t.amount), 0);

    const paidCount = monthFees.length;
    const complianceRate = totalActive > 0 ? Math.round((paidCount / totalActive) * 100) : 0;

    return {
      monthNum,
      label: monthsShort[i],
      fullName: months[i],
      feeIncome,
      otherInc,
      totalIncome: feeIncome + otherInc,
      expense,
      net: (feeIncome + otherInc) - expense,
      paidCount,
      complianceRate,
    };
  });

  const yearlyTotalIncome = yearlyAnalyticsMonths.reduce((s, m) => s + m.totalIncome, 0);
  const yearlyTotalExpense = yearlyAnalyticsMonths.reduce((s, m) => s + m.expense, 0);
  const yearlyNetProfit = yearlyTotalIncome - yearlyTotalExpense;
  const yearlyAvgMonthlyIncome = Math.round(yearlyTotalIncome / 12);
  const yearlyAvgCompliance = Math.round(yearlyAnalyticsMonths.reduce((s, m) => s + m.complianceRate, 0) / 12);
  const yearlyChartMax = Math.max(...yearlyAnalyticsMonths.flatMap((m) => [m.totalIncome, m.expense]), 1);

  // Income Breakdown by category
  const incomeCategoryBreakdown = ['iuran', 'ujian', 'donasi', 'pendaftaran', 'umum'].map((cat) => {
    let amount = 0;
    if (cat === 'iuran') {
      amount = fees.filter((f) => f.status === 'lunas' && f.period_year === analyticsYear).reduce((s, f) => s + Number(f.amount), 0);
    } else {
      amount = transactions
        .filter((t) => t.type === 'pemasukan' && t.category === cat && new Date(t.transaction_date).getFullYear() === analyticsYear)
        .reduce((s, t) => s + Number(t.amount), 0);
    }
    const percent = yearlyTotalIncome > 0 ? Math.round((amount / yearlyTotalIncome) * 100) : 0;
    return { category: cat, amount, percent };
  }).filter((c) => c.amount > 0 || c.category === 'iuran');

  // Expense Breakdown by category
  const expenseCategoryBreakdown = ['sewa', 'honor', 'peralatan', 'konsumsi', 'umum'].map((cat) => {
    const amount = transactions
      .filter((t) => t.type === 'pengeluaran' && t.category === cat && new Date(t.transaction_date).getFullYear() === analyticsYear)
      .reduce((s, t) => s + Number(t.amount), 0);
    const percent = yearlyTotalExpense > 0 ? Math.round((amount / yearlyTotalExpense) * 100) : 0;
    return { category: cat, amount, percent };
  }).filter((c) => c.amount > 0 || c.category === 'sewa');

  // Student Demographics
  const beltDistribution = OFFICIAL_BELTS.map((belt) => {
    const count = students.filter((s) => s.status === 'active' && s.current_belt?.toLowerCase().includes(belt.toLowerCase())).length;
    const percent = totalActive > 0 ? Math.round((count / totalActive) * 100) : 0;
    return { belt, count, percent, style: getBeltStyle(belt) };
  }).filter((b) => b.count > 0);

  const maleCount = students.filter((s) => s.gender?.toLowerCase().startsWith('l')).length;
  const femaleCount = students.filter((s) => s.gender?.toLowerCase().startsWith('p')).length;

  const statCards = [
    { label: 'Total Pemasukan Kas', value: `Rp ${totalIncome.toLocaleString('id-ID')}`, color: 'var(--md-sys-color-tertiary-container)', textColor: 'var(--md-sys-color-on-tertiary-container)', icon: '↑' },
    { label: 'Total Pengeluaran Kas', value: `Rp ${totalExpense.toLocaleString('id-ID')}`, color: 'var(--md-sys-color-error-container)', textColor: 'var(--md-sys-color-on-error-container)', icon: '↓' },
    { label: 'Sisa Saldo Kas (Net)', value: `Rp ${netProfit.toLocaleString('id-ID')}`, color: netProfit >= 0 ? 'var(--md-sys-color-primary-container)' : 'var(--md-sys-color-error-container)', textColor: netProfit >= 0 ? 'var(--md-sys-color-on-primary-container)' : 'var(--md-sys-color-on-error-container)', icon: '=' },
  ];

  return (
    <Navigation>
      <div className="space-y-6 pb-12 relative">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-3xl font-bold tracking-tight" style={{ color: 'var(--md-sys-color-on-surface)' }}>
              Keuangan Dojo
            </h2>
            <p className="mt-1 text-sm" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              Kelola kas operasional, pantau siswa yang belum membayar iuran, dan pantau performa finansial dojo.
            </p>
          </div>
          {activeTab === 'kas' && (
            <button onClick={openAddTxModal} className="apple-btn px-5 py-2.5 text-sm font-semibold cursor-pointer">
              <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>
              Tambah Transaksi
            </button>
          )}
        </div>

        {/* 3 Main Tabs */}
        <div
          className="flex p-1.5 rounded-2xl gap-1 border border-[var(--neu-border)] w-fit mb-4"
          style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed)' }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('kas')}
            className="px-5 py-2 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer"
            style={
              activeTab === 'kas'
                ? { background: 'var(--neu-accent-grad)', boxShadow: 'var(--neu-shadow-accent)', color: '#fff' }
                : { background: 'transparent', color: 'var(--md-sys-color-on-surface-variant)' }
            }
          >
            📋 Pembukuan &amp; Kas
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('penagihan')}
            className="px-5 py-2 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer flex items-center gap-1.5"
            style={
              activeTab === 'penagihan'
                ? { background: 'var(--neu-accent-grad)', boxShadow: 'var(--neu-shadow-accent)', color: '#fff' }
                : { background: 'transparent', color: 'var(--md-sys-color-on-surface-variant)' }
            }
          >
            <span>⚠️</span> Penagihan &amp; Tunggakan
            {totalUnpaidSelectedRange > 0 && (
              <span className="ml-1 px-1.5 py-0.5 text-[10px] bg-white text-red-600 rounded-full font-bold">
                {totalUnpaidSelectedRange}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('analytics')}
            className="px-5 py-2 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer"
            style={
              activeTab === 'analytics'
                ? { background: 'var(--neu-accent-grad)', boxShadow: 'var(--neu-shadow-accent)', color: '#fff' }
                : { background: 'transparent', color: 'var(--md-sys-color-on-surface-variant)' }
            }
          >
            📊 Analytics &amp; Tren
          </button>
        </div>

        {/* TAB 1: PEMBUKUAN & KAS */}
        {activeTab === 'kas' && (
          <div className="space-y-6 animate-fade-in">
            {/* Finance Stat Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {statCards.map(({ label, value, textColor, icon }) => (
                <div key={label} className="rounded-3xl p-5 flex flex-col gap-2 border border-[var(--neu-border)] transition-all duration-200"
                  style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}
                  onMouseEnter={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-hover)'; e.currentTarget.style.transform = 'translateY(-2px)'; }}
                  onMouseLeave={e => { e.currentTarget.style.boxShadow = 'var(--neu-shadow-flat)'; e.currentTarget.style.transform = ''; }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold opacity-75" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{label}</span>
                    <div className="w-10 h-10 rounded-2xl flex items-center justify-center border border-[var(--neu-border)]"
                      style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
                      <span className="text-lg">{icon}</span>
                    </div>
                  </div>
                  <p className="text-2xl font-bold" style={{ color: textColor || 'var(--md-sys-color-on-surface)' }}>{loading ? '—' : value}</p>
                </div>
              ))}
            </div>

            {/* Tren Keuangan 6 Bulan Terakhir */}
            <div className="rounded-3xl border border-[var(--neu-border)] p-6"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
                <div>
                  <h3 className="font-semibold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                    Tren Arus Kas 6 Bulan Terakhir
                  </h3>
                  <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                    Perbandingan real-time antara total penerimaan kas vs pengeluaran operasional dojo.
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs font-medium">
                  <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" /> Pemasukan
                  </span>
                  <span className="flex items-center gap-1.5 text-red-500">
                    <span className="w-3 h-3 rounded-sm bg-red-500 inline-block" /> Pengeluaran
                  </span>
                </div>
              </div>

              <div className="flex items-end gap-3 h-44 pt-4 pb-2 border-b border-[var(--md-sys-color-outline-variant)]">
                {chartData.map((d, i) => (
                  <div key={i} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group">
                    <div className="w-full flex items-end justify-center gap-1 h-36">
                      {/* Income Bar */}
                      <div
                        title={`Pemasukan ${d.label} ${d.year}: Rp ${d.income.toLocaleString('id-ID')}`}
                        className="w-full max-w-[28px] rounded-t-md transition-all duration-500 bg-emerald-500 hover:opacity-80 cursor-pointer"
                        style={{ height: `${(d.income / chartMax) * 100}%`, minHeight: d.income > 0 ? '6px' : '0' }}
                      />
                      {/* Expense Bar */}
                      <div
                        title={`Pengeluaran ${d.label} ${d.year}: Rp ${d.expense.toLocaleString('id-ID')}`}
                        className="w-full max-w-[28px] rounded-t-md transition-all duration-500 bg-red-500 hover:opacity-80 cursor-pointer"
                        style={{ height: `${(d.expense / chartMax) * 100}%`, minHeight: d.expense > 0 ? '6px' : '0' }}
                      />
                    </div>
                    <span className="text-[11px] font-semibold mt-1" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                      {d.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Jurnal Transaksi Kas Dojo */}
            <div className="rounded-3xl overflow-hidden border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
              <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--neu-border)]">
                <div>
                  <h3 className="font-semibold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                    Jurnal Transaksi Kas Dojo
                  </h3>
                  <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                    Catatan seluruh buku kas masuk dan keluar secara kronologis.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Type Filter */}
                  <select
                    className="text-xs py-1.5 px-3 rounded-xl outline-none transition-all"
                    style={neuInputStyle}
                    value={txFilterType}
                    onChange={(e) => setTxFilterType(e.target.value as any)}
                  >
                    <option value="all">Semua Tipe</option>
                    <option value="pemasukan">Pemasukan (+)</option>
                    <option value="pengeluaran">Pengeluaran (-)</option>
                  </select>

                  {/* Category Filter */}
                  <select
                    className="text-xs py-1.5 px-3 rounded-xl outline-none transition-all"
                    style={neuInputStyle}
                    value={txFilterCategory}
                    onChange={(e) => setTxFilterCategory(e.target.value)}
                  >
                    <option value="all">Semua Kategori</option>
                    <option value="iuran">Iuran Bulanan</option>
                    <option value="ujian">Ujian Sabuk</option>
                    <option value="donasi">Donasi</option>
                    <option value="sewa">Sewa Tempat</option>
                    <option value="honor">Honor Pelatih</option>
                    <option value="peralatan">Peralatan Dojo</option>
                    <option value="umum">Umum</option>
                  </select>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleExportKas('xlsx')}
                      className="apple-btn-secondary px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 cursor-pointer rounded-xl hover:text-white"
                      title="Unduh Jurnal Kas ke format Excel (.xlsx)"
                    >
                      <span>📊</span>
                      <span>Excel Kas</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportKas('csv')}
                      className="apple-btn-secondary px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 cursor-pointer rounded-xl hover:text-white"
                      title="Unduh Jurnal Kas ke format CSV (UTF-8 BOM)"
                    >
                      <span>📄</span>
                      <span>CSV Kas</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Search Bar Transaksi */}
              <div className="px-5 py-3 border-b border-[var(--neu-border)]">
                <input
                  type="text"
                  placeholder="Cari transaksi berdasarkan keterangan atau kategori..."
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  className="w-full text-xs py-2.5 px-4 rounded-xl outline-none transition-all"
                  style={neuInputStyle}
                />
              </div>

              {loading ? (
                <div className="p-6 space-y-3">{[1, 2, 3].map((i) => <div key={i} className="h-10 animate-pulse rounded-2xl" style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }} />)}</div>
              ) : sortedTransactions.length === 0 ? (
                <div className="p-8 text-center text-sm" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                  Tidak ada catatan transaksi yang sesuai.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
                        <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/5 select-none"
                          style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                          onClick={() => handleTxSort('transaction_date')}>
                          Tanggal {sortTxField === 'transaction_date' ? (sortTxOrder === 'asc' ? '▲' : '▼') : '⇅'}
                        </th>
                        <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wider cursor-pointer hover:bg-white/5 select-none"
                          style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                          onClick={() => handleTxSort('type')}>
                          Tipe {sortTxField === 'type' ? (sortTxOrder === 'asc' ? '▲' : '▼') : '⇅'}
                        </th>
                        <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wider"
                          style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                          Kategori
                        </th>
                        <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wider"
                          style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                          Keterangan
                        </th>
                        <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wider text-right cursor-pointer hover:bg-white/5 select-none"
                          style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                          onClick={() => handleTxSort('amount')}>
                          Nominal {sortTxField === 'amount' ? (sortTxOrder === 'asc' ? '▲' : '▼') : '⇅'}
                        </th>
                        <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wider text-right"
                          style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedTransactions.map((tx, idx) => (
                        <tr key={tx.id} style={{ borderBottom: idx < sortedTransactions.length - 1 ? '1px solid var(--md-sys-color-outline-variant)' : 'none' }}
                          className="hover:bg-white/5 transition-colors">
                          <td className="px-5 py-3.5 text-sm" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{tx.transaction_date}</td>
                          <td className="px-5 py-3.5">
                            <span className="px-2.5 py-1 rounded-[var(--md-sys-shape-corner-full)] text-xs font-semibold"
                              style={tx.type === 'pemasukan'
                                ? { background: 'var(--md-sys-color-tertiary-container)', color: 'var(--md-sys-color-on-tertiary-container)' }
                                : { background: 'var(--md-sys-color-error-container)', color: 'var(--md-sys-color-on-error-container)' }
                              }>
                              {tx.type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran'}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-sm capitalize" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>{tx.category}</td>
                          <td className="px-5 py-3.5 text-sm font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>{tx.description}</td>
                          <td className={`px-5 py-3.5 text-sm text-right font-bold`}
                            style={{ color: tx.type === 'pemasukan' ? 'var(--md-sys-color-tertiary)' : 'var(--md-sys-color-error)' }}>
                            {tx.type === 'pemasukan' ? '+' : '-'} Rp {Number(tx.amount).toLocaleString('id-ID')}
                          </td>
                          <td className="px-5 py-3.5 text-sm text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button onClick={() => openEditTxModal(tx)} className="apple-btn-secondary py-1 px-2.5 text-xs font-semibold cursor-pointer">Edit</button>
                              <button onClick={() => handleDeleteTx(tx.id)} className="apple-btn-secondary py-1 px-2.5 text-xs font-semibold cursor-pointer" style={{ color: 'var(--md-sys-color-error)', borderColor: 'rgba(255,82,82,0.3)' }}>Hapus</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: PENAGIHAN & TUNGGAKAN IURAN */}
        {activeTab === 'penagihan' && (
          <div className="space-y-6 animate-fade-in">
            {/* KPI Cards Penagihan */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-3xl p-5 flex flex-col justify-between border border-[var(--neu-border)] transition-all duration-200"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold" style={{ color: 'var(--md-sys-color-error)' }}>
                    Ada Tunggakan ({billingPeriodLabel})
                  </span>
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center border border-[var(--neu-border)]"
                    style={{ background: 'rgba(248,113,113,0.12)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
                    <span className="text-sm">⚠️</span>
                  </div>
                </div>
                <div className="mt-3">
                  <p className="text-2xl font-black text-red-500">
                    {loading ? '—' : `${totalUnpaidSelectedRange} Siswa`}
                  </p>
                  <p className="text-[11px] mt-0.5 opacity-75" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    dari total {totalActive} siswa aktif dojo
                  </p>
                </div>
              </div>

              <div className="rounded-3xl p-5 flex flex-col justify-between border border-[var(--neu-border)] transition-all duration-200"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                    Tertunggak Periode Ini
                  </span>
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center border border-[var(--neu-border)]"
                    style={{ background: 'rgba(251,191,36,0.12)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
                    <span className="text-sm">💰</span>
                  </div>
                </div>
                <div className="mt-3">
                  <p className="text-2xl font-black text-amber-500">
                    {loading ? '—' : `Rp ${totalUnpaidNominalSelectedRange.toLocaleString('id-ID')}`}
                  </p>
                  <p className="text-[11px] mt-0.5" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    potensi tagihan dalam rentang ini
                  </p>
                </div>
              </div>

              <div className="rounded-3xl p-5 flex flex-col justify-between border border-[var(--neu-border)] transition-all duration-200"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold" style={{ color: '#34d399' }}>
                    Kehadiran &amp; Kepatuhan
                  </span>
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center border border-[var(--neu-border)]"
                    style={{ background: 'rgba(52,211,153,0.12)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
                    <span className="text-sm">🎯</span>
                  </div>
                </div>
                <div className="mt-3">
                  <p className="text-2xl font-black text-emerald-500">
                    {loading ? '—' : `${avgAttendanceRate}%`}
                  </p>
                  <p className="text-[11px] mt-0.5 opacity-75" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    kehadiran rata-rata · {totalPaidSelectedRange}/{totalActive} lunas ({billingComplianceRate}%)
                  </p>
                </div>
              </div>

              <div className="rounded-3xl p-5 flex flex-col justify-between border border-[var(--neu-border)] transition-all duration-200"
                style={{ background: multiMonthArrearsCount > 0 ? 'rgba(239, 68, 68, 0.08)' : 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold" style={{ color: multiMonthArrearsCount > 0 ? 'var(--md-sys-color-error)' : 'var(--md-sys-color-on-surface)' }}>
                    Nunggak &gt; 1 Bulan
                  </span>
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center border border-[var(--neu-border)]"
                    style={{ background: 'rgba(248,113,113,0.12)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
                    <span className="text-sm">🚨</span>
                  </div>
                </div>
                <div className="mt-3">
                  <p className="text-2xl font-black" style={{ color: multiMonthArrearsCount > 0 ? 'var(--md-sys-color-error)' : 'var(--md-sys-color-on-surface)' }}>
                    {loading ? '—' : `${multiMonthArrearsCount} Siswa`}
                  </p>
                  <p className="text-[11px] mt-0.5" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    memiliki akumulasi tunggakan
                  </p>
                </div>
              </div>
            </div>

            {/* Filter & Control Bar */}
            <div className="rounded-3xl p-5 flex flex-col gap-4 border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  {/* Period Range Selector */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Dari:</span>
                      <select
                        className="text-xs py-1.5 px-2.5 rounded-xl outline-none transition-all"
                        style={neuInputStyle}
                        value={billingStartMonth}
                        onChange={(e) => setBillingStartMonth(Number(e.target.value))}
                      >
                        {months.map((m, idx) => (
                          <option key={idx} value={idx + 1}>{m}</option>
                        ))}
                      </select>
                      <input
                        type="number"
                        className="text-xs py-1.5 px-2 w-18 rounded-xl outline-none transition-all text-center"
                        style={neuInputStyle}
                        value={billingStartYear}
                        onChange={(e) => setBillingStartYear(Number(e.target.value))}
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Sampai:</span>
                      <select
                        className="text-xs py-1.5 px-2.5 rounded-xl outline-none transition-all"
                        style={neuInputStyle}
                        value={billingEndMonth}
                        onChange={(e) => setBillingEndMonth(Number(e.target.value))}
                      >
                        {months.map((m, idx) => (
                          <option key={idx} value={idx + 1}>{m}</option>
                        ))}
                      </select>
                      <input
                        type="number"
                        className="text-xs py-1.5 px-2 w-18 rounded-xl outline-none transition-all text-center"
                        style={neuInputStyle}
                        value={billingEndYear}
                        onChange={(e) => setBillingEndYear(Number(e.target.value))}
                      />
                    </div>

                    {/* Quick Presets */}
                    <div className="flex items-center gap-1.5 ml-1">
                      <button
                        type="button"
                        onClick={() => handleSetPreset('thisMonth')}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-[var(--neu-border)] transition-all hover:bg-white/5 cursor-pointer"
                        style={{ background: 'var(--neu-surface-low)', color: 'var(--md-sys-color-on-surface)' }}
                      >
                        Bulan Ini
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetPreset('last3Months')}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-[var(--neu-border)] transition-all hover:bg-white/5 cursor-pointer"
                        style={{ background: 'var(--neu-surface-low)', color: 'var(--md-sys-color-on-surface)' }}
                      >
                        3 Bulan
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetPreset('thisYear')}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-[var(--neu-border)] transition-all hover:bg-white/5 cursor-pointer"
                        style={{ background: 'var(--neu-surface-low)', color: 'var(--md-sys-color-on-surface)' }}
                      >
                        Tahun Ini
                      </button>
                    </div>
                  </div>

                  {/* Status Filter */}
                  <div
                    className="flex p-1 rounded-xl gap-1 border border-[var(--neu-border)]"
                    style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed)' }}
                  >
                    <button
                      type="button"
                      onClick={() => setBillingStatusFilter('belum_lunas')}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer"
                      style={
                        billingStatusFilter === 'belum_lunas'
                          ? { background: 'var(--neu-accent-grad)', boxShadow: 'var(--neu-shadow-accent)', color: '#fff' }
                          : { background: 'transparent', color: 'var(--md-sys-color-on-surface-variant)' }
                      }
                    >
                      Belum Lunas ({totalUnpaidSelectedRange})
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingStatusFilter('lunas')}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer"
                      style={
                        billingStatusFilter === 'lunas'
                          ? { background: 'var(--neu-accent-grad)', boxShadow: 'var(--neu-shadow-accent)', color: '#fff' }
                          : { background: 'transparent', color: 'var(--md-sys-color-on-surface-variant)' }
                      }
                    >
                      Lunas ({totalPaidSelectedRange})
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingStatusFilter('all')}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer"
                      style={
                        billingStatusFilter === 'all'
                          ? { background: 'var(--neu-accent-grad)', boxShadow: 'var(--neu-shadow-accent)', color: '#fff' }
                          : { background: 'transparent', color: 'var(--md-sys-color-on-surface-variant)' }
                      }
                    >
                      Semua ({totalActive})
                    </button>
                  </div>
                </div>

                {/* Export Actions */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleExportBilling('xlsx')}
                    className="apple-btn-secondary px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 cursor-pointer rounded-xl hover:text-white"
                    title="Unduh rekap tagihan & absensi format Excel (.xlsx)"
                  >
                    <span>📊</span>
                    <span>Excel Rekap</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportBilling('csv')}
                    className="apple-btn-secondary px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 cursor-pointer rounded-xl hover:text-white"
                    title="Unduh rekap tagihan & absensi format CSV (UTF-8 BOM)"
                  >
                    <span>📄</span>
                    <span>CSV Rekap</span>
                  </button>
                </div>
              </div>

              {/* Search & Belt Sub-filter */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[var(--neu-border)]">
                <div className="sm:col-span-2 relative">
                  <input
                    type="text"
                    placeholder="Cari nama siswa, orang tua, atau nomor telepon..."
                    value={billingSearch}
                    onChange={(e) => setBillingSearch(e.target.value)}
                    className="w-full text-xs py-2.5 pl-9 pr-3 rounded-xl outline-none transition-all"
                    style={neuInputStyle}
                  />
                  <svg className="w-4 h-4 absolute left-3 top-3 text-[var(--md-sys-color-on-surface-variant)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  {billingSearch && (
                    <button
                      onClick={() => setBillingSearch('')}
                      className="absolute right-3 top-2.5 text-xs text-[var(--md-sys-color-on-surface-variant)] hover:text-white"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div>
                  <select
                    className="w-full text-xs py-2.5 px-3 rounded-xl outline-none transition-all"
                    style={neuInputStyle}
                    value={billingBeltFilter}
                    onChange={(e) => setBillingBeltFilter(e.target.value)}
                  >
                    <option value="">Semua Tingkat Sabuk</option>
                    {OFFICIAL_BELTS.map((belt) => (
                      <option key={belt} value={belt}>Sabuk {belt}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Billing List Table */}
            <div className="rounded-3xl overflow-hidden border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
              <div className="px-6 py-4 flex items-center justify-between border-b border-[var(--neu-border)]">
                <div>
                  <h3 className="font-semibold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                    Daftar Penagihan &amp; Rekap Siswa ({billingPeriodLabel})
                  </h3>
                  <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                    Menampilkan {filteredBillingList.length} siswa sesuai filter rentang periode.
                  </p>
                </div>
                <div className="text-xs font-semibold px-3 py-1 rounded-full border border-[var(--neu-border)] flex items-center gap-1.5"
                  style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)', color: '#34d399' }}>
                  <span>🏦</span>
                  <span>Rekening: <b>{dojoSettings.bank_name} {dojoSettings.bank_account_number}</b></span>
                </div>
              </div>

              {fees.filter(f => f.status === 'menunggu_verifikasi').length > 0 && (
                <div className="px-6 py-3 border-b border-[var(--neu-border)] bg-amber-500/10 space-y-2">
                  <p className="text-xs font-bold text-amber-400">
                    ⏳ Menunggu Verifikasi Transfer ({fees.filter(f => f.status === 'menunggu_verifikasi').length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {fees.filter(f => f.status === 'menunggu_verifikasi').map(pf => {
                      const st = students.find(s => s.id === pf.student_id);
                      return (
                        <div key={pf.id} className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--neu-surface)] border border-amber-500/30 text-xs">
                          <span className="font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                            {st?.full_name || 'Siswa'} ({MONTH_NAMES[pf.period_month - 1]} {pf.period_year})
                          </span>
                          {pf.payment_proof_note && (
                            <span className="text-[11px] opacity-75">· {pf.payment_proof_note}</span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleVerifyPaymentProof(pf)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold text-[11px] cursor-pointer hover:opacity-90"
                          >
                            ✓ Verifikasi & Lunasi
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {loading ? (
                <div className="p-6 space-y-3">{[1, 2, 3, 4].map((i) => <div key={i} className="h-14 animate-pulse rounded-[var(--md-sys-shape-corner-medium)]" style={{ background: 'var(--md-sys-color-surface-container)' }} />)}</div>
              ) : filteredBillingList.length === 0 ? (
                <div className="p-12 text-center">
                  <span className="text-4xl">🎉</span>
                  <h4 className="text-base font-bold mt-2" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                    Tidak ada data siswa
                  </h4>
                  <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-1">
                    {billingStatusFilter === 'belum_lunas'
                      ? `Hebat! Semua siswa sudah melunasi iuran untuk periode ${billingPeriodLabel}.`
                      : 'Tidak ditemukan siswa dengan filter yang dipilih.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr style={{ background: 'var(--md-sys-color-surface-container)' }}>
                        <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                          Siswa &amp; Sabuk
                        </th>
                        <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                          Orang Tua / Kontak WA
                        </th>
                        <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                          Rekap Kehadiran
                        </th>
                        <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                          Status Iuran Rentang Ini
                        </th>
                        <th className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wider text-right" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                          Aksi Penagihan
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredBillingList.map(({ student, rangeBilling, attendanceStats, isPaid }, idx) => {
                        const beltStyle = getBeltBadge(student.current_belt);
                        const hasPhone = Boolean(student.phone);
                        const isCopied = copiedStudentId === student.id;

                        return (
                          <tr key={student.id} style={{ borderBottom: idx < filteredBillingList.length - 1 ? '1px solid var(--md-sys-color-outline-variant)' : 'none' }}
                            className="hover:bg-white/5 transition-colors">
                            {/* Student Name & Belt */}
                            <td className="px-5 py-4">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] font-bold flex items-center justify-center text-xs flex-shrink-0">
                                  {student.full_name?.slice(0, 2).toUpperCase() || 'SW'}
                                </div>
                                <div>
                                  <div className="font-semibold text-sm" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                                    {student.full_name}
                                  </div>
                                  <div className="flex items-center gap-1.5 mt-0.5">
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${beltStyle.bg} ${beltStyle.text} ${beltStyle.border}`}>
                                      🥋 {student.current_belt || 'Putih'}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Parent & Phone */}
                            <td className="px-5 py-4">
                              <div className="text-xs font-medium" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                                {student.parent_name ? `Bpk/Ibu ${student.parent_name}` : '— (Data ortu belum lengkap)'}
                              </div>
                              <div className="flex items-center gap-1.5 mt-1 text-xs" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                                {hasPhone ? (
                                  <>
                                    <span className="font-mono text-[11px]">{student.phone}</span>
                                    <a
                                      href={`https://wa.me/${formatWhatsAppNumber(student.phone)}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-emerald-500 hover:text-emerald-400 font-semibold text-[10px] flex items-center gap-0.5"
                                    >
                                      Chat WA ↗
                                    </a>
                                  </>
                                ) : (
                                  <span className="text-red-400 text-[10px]">No HP belum ada</span>
                                )}
                              </div>
                            </td>

                            {/* Attendance Stats Column */}
                            <td className="px-5 py-4">
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                      attendanceStats.attendancePct >= 80
                                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                        : attendanceStats.attendancePct >= 60
                                        ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                                        : 'bg-red-500/15 text-red-400 border border-red-500/30'
                                    }`}
                                  >
                                    <span>🎯</span> {attendanceStats.attendancePct}% ({attendanceStats.hadir}/{attendanceStats.totalSessions} Sesi)
                                  </span>
                                </div>
                                <div className="text-[10px] flex items-center gap-2" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                                  <span title="Hadir" className="text-emerald-400 font-semibold">H: {attendanceStats.hadir}</span>
                                  <span>•</span>
                                  <span title="Izin" className="text-sky-400 font-semibold">I: {attendanceStats.izin}</span>
                                  <span>•</span>
                                  <span title="Sakit" className="text-amber-400 font-semibold">S: {attendanceStats.sakit}</span>
                                  <span>•</span>
                                  <span title="Alpha" className="text-red-400 font-semibold">A: {attendanceStats.alpha}</span>
                                </div>
                              </div>
                            </td>

                            {/* Status Selected Range */}
                            <td className="px-5 py-4">
                              {rangeBilling.isBeforeJoinEntirely ? (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                                    style={{ background: 'var(--neu-surface-low)', color: 'var(--md-sys-color-on-surface-variant)', border: '1px solid var(--neu-border)' }}>
                                    <span>ℹ️</span> Belum Bergabung
                                  </span>
                                  <p className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">
                                    Join: {student.join_date || '-'}
                                  </p>
                                </div>
                              ) : isPaid ? (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                                    style={{ background: 'var(--md-sys-color-tertiary-container)', color: 'var(--md-sys-color-on-tertiary-container)' }}>
                                    <span>✓</span> Lunas
                                  </span>
                                  <p className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">
                                    {rangeBilling.paidMonthsCount} bulan sejak bergabung telah terbayar
                                  </p>
                                </div>
                              ) : (
                                <div className="space-y-1">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-400 border border-red-500/30">
                                    ⚠️ {rangeBilling.unpaidCount} Bulan Belum Lunas
                                  </span>
                                  <p className="text-xs font-bold text-red-500">
                                    Rp {rangeBilling.totalUnpaidAmount.toLocaleString('id-ID')}
                                  </p>
                                  <p className="text-[9px] text-[var(--md-sys-color-on-surface-variant)] max-w-xs truncate" title={rangeBilling.unpaidMonthDetails.join(', ')}>
                                    {rangeBilling.unpaidMonthDetails.join(', ')}
                                  </p>
                                </div>
                              )}
                            </td>

                            {/* Action Buttons */}
                            <td className="px-5 py-4 text-right">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                {/* 1-Click WhatsApp Recap & Reminder */}
                                <button
                                  type="button"
                                  onClick={() => handleSendWhatsApp(student, rangeBilling, attendanceStats)}
                                  className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm flex items-center gap-1 cursor-pointer"
                                  title="Kirim pesan rekap kehadiran & iuran ke WhatsApp Orang Tua"
                                >
                                  <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
                                    <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.771-5.764-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.299.045-.677.063-1.092-.069-.252-.08-.575-.187-.988-.365-1.739-.751-2.874-2.502-2.961-2.617-.087-.116-.708-.94-.708-1.793s.448-1.273.607-1.446c.159-.173.346-.217.462-.217l.332.006c.106.005.249-.04.39.298.144.347.491 1.2.534 1.287.043.087.072.188.014.304-.058.116-.087.188-.173.289l-.26.304c-.087.086-.177.18-.076.354.101.174.449.741.964 1.201.662.591 1.221.774 1.394.86s.275.072.376-.044c.101-.116.433-.506.549-.68.116-.173.231-.145.39-.087s1.011.477 1.184.564.289.13.332.202c.043.073.043.419-.101.824z" />
                                  </svg>
                                  Tagih WA
                                </button>

                                {/* Copy Message */}
                                <button
                                  type="button"
                                  onClick={() => handleCopyWhatsAppText(student, rangeBilling, attendanceStats)}
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[var(--md-sys-color-outline-variant)] hover:bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface)] transition-all flex items-center gap-1 cursor-pointer"
                                  title="Salin teks rekap lengkap ke clipboard"
                                >
                                  {isCopied ? (
                                    <span className="text-emerald-500 font-bold">✓ Tersalin</span>
                                  ) : (
                                    <>
                                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                      </svg>
                                      Salin
                                    </>
                                  )}
                                </button>

                                {/* Quick Pay Button */}
                                {!rangeBilling.isBeforeJoinEntirely && !isPaid ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const firstUnpaid = rangeBilling.periodDetails.find((p) => !p.isPaid && !p.isBeforeJoin);
                                      openQuickPay(student, firstUnpaid?.fee, firstUnpaid?.month, firstUnpaid?.year);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--md-sys-color-primary)] hover:opacity-90 text-white transition-all cursor-pointer"
                                  >
                                    Bayar
                                  </button>
                                ) : isPaid && !rangeBilling.isBeforeJoinEntirely ? (
                                  <span className="px-2.5 py-1 text-xs font-semibold text-emerald-500 flex items-center gap-1">
                                    ✓ Lunas
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-1 text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)] flex items-center gap-1">
                                    —
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: ANALYTICS & TREN */}
        {activeTab === 'analytics' && (
          <div className="space-y-6 animate-fade-in">
            {/* Year Selector & Summary Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-3xl border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
              <div>
                <h3 className="font-bold text-lg" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                  Performa Finansial &amp; Analisis Dojo
                </h3>
                <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                  Analisis terpadu tren pemasukan, efisiensi kas operasional, dan tingkat kepatuhan atlet.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                  Tahun Analisis:
                </span>
                <select
                  className="text-xs py-1.5 px-3 rounded-xl font-bold outline-none transition-all"
                  style={neuInputStyle}
                  value={analyticsYear}
                  onChange={(e) => {
                    const yr = Number(e.target.value);
                    setAnalyticsYear(yr);
                    showToast('Tahun Analisis Berubah', `Memuat visualisasi tren finansial tahun ${yr}`, 'info', '📊');
                  }}
                >
                  {[2024, 2025, 2026, 2027].map((yr) => (
                    <option key={yr} value={yr}>Tahun {yr}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Executive KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 rounded-3xl border border-[var(--neu-border)] flex flex-col justify-between transition-all duration-200"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <span className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                  Total Pemasukan ({analyticsYear})
                </span>
                <div className="mt-2">
                  <p className="text-2xl font-black text-emerald-500">
                    Rp {yearlyTotalIncome.toLocaleString('id-ID')}
                  </p>
                  <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                    Iuran: Rp {fees.filter(f => f.status === 'lunas' && f.period_year === analyticsYear).reduce((s, f) => s + Number(f.amount), 0).toLocaleString('id-ID')}
                  </p>
                </div>
              </div>

              <div className="p-5 rounded-3xl border border-[var(--neu-border)] flex flex-col justify-between transition-all duration-200"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <span className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                  Total Pengeluaran ({analyticsYear})
                </span>
                <div className="mt-2">
                  <p className="text-2xl font-black text-red-500">
                    Rp {yearlyTotalExpense.toLocaleString('id-ID')}
                  </p>
                  <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                    Sewa, honor pelatih, dll
                  </p>
                </div>
              </div>

              <div className="p-5 rounded-3xl border border-[var(--neu-border)] flex flex-col justify-between transition-all duration-200"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <span className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                  Surplus / Net Profit ({analyticsYear})
                </span>
                <div className="mt-2">
                  <p className={`text-2xl font-black ${yearlyNetProfit >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                    Rp {yearlyNetProfit.toLocaleString('id-ID')}
                  </p>
                  <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                    Rata-rata/bln: Rp {yearlyAvgMonthlyIncome.toLocaleString('id-ID')}
                  </p>
                </div>
              </div>

              <div className="p-5 rounded-3xl border border-[var(--neu-border)] flex flex-col justify-between transition-all duration-200"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <span className="text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                  Rata-rata Kepatuhan Iuran
                </span>
                <div className="mt-2">
                  <p className="text-2xl font-black text-blue-400">
                    {yearlyAvgCompliance}%
                  </p>
                  <p className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                    dari {totalActive} atlet aktif
                  </p>
                </div>
              </div>
            </div>

            {/* 12-Month Yearly Cash Flow Chart */}
            <div className="rounded-3xl p-6 border border-[var(--neu-border)] transition-all duration-200"
              style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
                <div>
                  <h4 className="font-bold text-base" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                    Grafik Arus Kas Bulanan (12 Bulan {analyticsYear})
                  </h4>
                  <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                    Visualisasi pemasukan vs pengeluaran riil setiap bulan di tahun {analyticsYear}.
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs font-medium">
                  <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block" /> Pemasukan
                  </span>
                  <span className="flex items-center gap-1.5 text-red-500">
                    <span className="w-3 h-3 rounded-sm bg-red-500 inline-block" /> Pengeluaran
                  </span>
                </div>
              </div>

              <div className="flex items-end gap-2 sm:gap-3 h-52 pt-4 pb-2 border-b border-[var(--neu-border)]">
                {yearlyAnalyticsMonths.map((m, i) => (
                  <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end group">
                    <div className="w-full flex items-end justify-center gap-0.5 sm:gap-1 h-40">
                      {/* Income Bar */}
                      <div
                        title={`${m.fullName} ${analyticsYear} Pemasukan: Rp ${m.totalIncome.toLocaleString('id-ID')}`}
                        className="w-full max-w-[20px] rounded-t-md transition-all duration-500 bg-emerald-500 hover:opacity-80 cursor-pointer"
                        style={{ height: `${(m.totalIncome / yearlyChartMax) * 100}%`, minHeight: m.totalIncome > 0 ? '4px' : '0' }}
                      />
                      {/* Expense Bar */}
                      <div
                        title={`${m.fullName} ${analyticsYear} Pengeluaran: Rp ${m.expense.toLocaleString('id-ID')}`}
                        className="w-full max-w-[20px] rounded-t-md transition-all duration-500 bg-red-500 hover:opacity-80 cursor-pointer"
                        style={{ height: `${(m.expense / yearlyChartMax) * 100}%`, minHeight: m.expense > 0 ? '4px' : '0' }}
                      />
                    </div>
                    <span className="text-[10px] font-semibold mt-1" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                      {m.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Income & Expense Breakdown Grids */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Income Categories Breakdown */}
              <div className="rounded-3xl p-6 border border-[var(--neu-border)] transition-all duration-200"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <h4 className="font-bold text-base mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                  Sumber Pemasukan ({analyticsYear})
                </h4>
                <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] mb-4">
                  Distribusi pemasukan kas berdasarkan kategori.
                </p>

                <div className="space-y-3">
                  {incomeCategoryBreakdown.map((c) => (
                    <div key={c.category} className="space-y-1">
                      <div className="flex justify-between text-xs font-semibold">
                        <span className="capitalize" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                          {c.category === 'iuran' ? '🥋 Iuran Bulanan Siswa' : c.category === 'ujian' ? '📜 Ujian Kenaikan Sabuk' : c.category === 'donasi' ? '🎁 Donasi & Sponsor' : c.category}
                        </span>
                        <span className="text-emerald-600 dark:text-emerald-400">
                          Rp {c.amount.toLocaleString('id-ID')} ({c.percent}%)
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'var(--neu-surface-low)' }}>
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                          style={{ width: `${c.percent}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Expense Categories Breakdown */}
              <div className="rounded-3xl p-6 border border-[var(--neu-border)] transition-all duration-200"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <h4 className="font-bold text-base mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                  Alokasi Pengeluaran ({analyticsYear})
                </h4>
                <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] mb-4">
                  Distribusi belanja operasional dojo berdasarkan pos anggaran.
                </p>

                {expenseCategoryBreakdown.length === 0 ? (
                  <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] py-4">Belum ada catatan pengeluaran di tahun {analyticsYear}.</p>
                ) : (
                  <div className="space-y-3">
                    {expenseCategoryBreakdown.map((c) => (
                      <div key={c.category} className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="capitalize" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                            {c.category === 'sewa' ? '🏠 Sewa Gedung & Tempat' : c.category === 'honor' ? '🥋 Honor & Insentif Pelatih' : c.category === 'peralatan' ? '🥊 Peralatan & Matras' : c.category}
                          </span>
                          <span className="text-red-500">
                            Rp {c.amount.toLocaleString('id-ID')} ({c.percent}%)
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'var(--neu-surface-low)' }}>
                          <div
                            className="h-full bg-red-500 rounded-full transition-all duration-500"
                            style={{ width: `${c.percent}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Demographics & Belt Distribution */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Belt Distribution */}
              <div className="rounded-3xl p-6 border border-[var(--neu-border)] transition-all duration-200"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <h4 className="font-bold text-base mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                  Distribusi Sabuk Siswa Aktif
                </h4>
                <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] mb-4">
                  Komposisi tingkatan sabuk {totalActive} atlet karate aktif di Dojo KKI DPL.
                </p>

                <div className="space-y-2.5">
                  {beltDistribution.map((b) => (
                    <div key={b.belt} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${b.style.bg} ${b.style.text} ${b.style.border}`}>
                          Sabuk {b.belt}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-semibold">
                        <span style={{ color: 'var(--md-sys-color-on-surface)' }}>{b.count} Atlet</span>
                        <span className="text-[var(--md-sys-color-on-surface-variant)] text-[11px]">({b.percent}%)</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Gender & Athlete Stats */}
              <div className="rounded-3xl p-6 border border-[var(--neu-border)] transition-all duration-200 flex flex-col justify-between"
                style={{ background: 'var(--neu-surface)', boxShadow: 'var(--neu-shadow-flat)' }}>
                <div>
                  <h4 className="font-bold text-base mb-1" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                    Demografi &amp; Partisipasi Atlet
                  </h4>
                  <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] mb-4">
                    Rasio gender dan status keaktifan peserta didik.
                  </p>

                  <div className="grid grid-cols-2 gap-4 mt-2">
                    <div className="p-4 rounded-2xl bg-[var(--md-sys-color-surface-container)] flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-blue-500/20 text-blue-500 font-bold flex items-center justify-center text-lg">
                        🥋
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">Laki-laki</span>
                        <p className="text-lg font-bold" style={{ color: 'var(--md-sys-color-on-surface)' }}>{maleCount} Atlet</p>
                      </div>
                    </div>

                    <div className="p-4 rounded-2xl bg-[var(--md-sys-color-surface-container)] flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-pink-500/20 text-pink-500 font-bold flex items-center justify-center text-lg">
                        🥋
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">Perempuan</span>
                        <p className="text-lg font-bold" style={{ color: 'var(--md-sys-color-on-surface)' }}>{femaleCount} Atlet</p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-[var(--md-sys-color-outline-variant)]">
                  <div className="flex justify-between text-xs font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                    <span>Total Siswa Terdaftar: {students.length} Siswa</span>
                    <span className="text-emerald-500">{totalActive} Aktif ({students.length > 0 ? Math.round((totalActive/students.length)*100) : 0}%)</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Modal Kas Transaction */}
        <M3Dialog open={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingTx ? 'Edit Transaksi Kas' : 'Tambah Transaksi Kas'}>
          <form onSubmit={handleTxSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className={fieldWrap}>
                <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Tipe</label>
                <select className={inputClass} value={txType} onChange={(e) => { const v = e.target.value as 'pemasukan' | 'pengeluaran'; setTxType(v); setTxCategory(v === 'pemasukan' ? 'iuran' : 'sewa'); }}>
                  <option value="pemasukan">Pemasukan</option>
                  <option value="pengeluaran">Pengeluaran</option>
                </select>
              </div>
              <div className={fieldWrap}>
                <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Kategori</label>
                <select className={inputClass} value={txCategory} onChange={(e) => setTxCategory(e.target.value)}>
                  {txType === 'pemasukan'
                    ? ['iuran', 'ujian', 'donasi', 'umum'].map((c) => <option key={c} value={c} className="capitalize">{c}</option>)
                    : ['sewa', 'honor', 'peralatan', 'umum'].map((c) => <option key={c} value={c} className="capitalize">{c}</option>)
                  }
                </select>
              </div>
            </div>
            <div className={fieldWrap}>
              <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Nominal (Rp) *</label>
              <input type="number" required className={inputClass} value={txAmount} onChange={(e) => setTxAmount(Number(e.target.value))} />
            </div>
            <div className={fieldWrap}>
              <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Tanggal *</label>
              <input type="date" required className={inputClass} value={txDate} onChange={(e) => setTxDate(e.target.value)} />
            </div>
            <div className={fieldWrap}>
              <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Keterangan *</label>
              <input type="text" required className={inputClass} placeholder="mis. Beli matras latihan baru" value={txDescription} onChange={(e) => setTxDescription(e.target.value)} />
            </div>
            <div className="flex justify-end gap-3 pt-4 border-t border-[var(--neu-border)]">
              <button type="button" onClick={() => setIsModalOpen(false)} className="apple-btn-secondary px-5 py-2.5 text-sm cursor-pointer">Batal</button>
              <button type="submit" className="apple-btn px-5 py-2.5 text-sm font-semibold cursor-pointer">Simpan</button>
            </div>
          </form>
        </M3Dialog>

        {/* Modal Quick Pay (Pelunasan Cepat Penagihan) */}
        <M3Dialog
          open={quickPayOpen}
          onClose={() => setQuickPayOpen(false)}
          title={`Pelunasan Iuran: ${quickPayStudent?.full_name || ''}`}
        >
          <form onSubmit={handleQuickPaySubmit} className="space-y-4">
            {quickPayMsg && (
              <div className="p-3 rounded-2xl text-xs bg-red-500/20 text-red-400 border border-red-500/30">
                {quickPayMsg}
              </div>
            )}

            <div className="p-3.5 rounded-2xl border border-[var(--neu-border)] space-y-1.5"
              style={{ background: 'var(--neu-surface-low)', boxShadow: 'var(--neu-shadow-pressed-sm)' }}>
              <div className="flex justify-between items-center text-xs">
                <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Target Bulan:</span>
                <div className="flex items-center gap-1.5">
                  <select
                    className="text-xs py-1 px-2 rounded-lg outline-none"
                    style={neuInputStyle}
                    value={quickPayMonth}
                    onChange={(e) => {
                      const newMonth = Number(e.target.value);
                      setQuickPayMonth(newMonth);
                      if (quickPayStudent) {
                        const matched = fees.find(
                          (f) => f.student_id === quickPayStudent.id && Number(f.period_month) === newMonth && Number(f.period_year) === Number(quickPayYear)
                        );
                        setQuickPayFee(matched || null);
                        if (matched) setQuickPayAmount(Number(matched.amount));
                      }
                    }}
                  >
                    {months.map((m, idx) => (
                      <option key={idx} value={idx + 1}>{m}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    className="text-xs py-1 px-2 w-16 rounded-lg outline-none text-center"
                    style={neuInputStyle}
                    value={quickPayYear}
                    onChange={(e) => {
                      const newYear = Number(e.target.value);
                      setQuickPayYear(newYear);
                      if (quickPayStudent) {
                        const matched = fees.find(
                          (f) => f.student_id === quickPayStudent.id && Number(f.period_month) === Number(quickPayMonth) && Number(f.period_year) === newYear
                        );
                        setQuickPayFee(matched || null);
                        if (matched) setQuickPayAmount(Number(matched.amount));
                      }
                    }}
                  />
                </div>
              </div>
              <div className="flex justify-between text-xs">
                <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Siswa:</span>
                <span className="font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                  {quickPayStudent?.full_name} ({quickPayStudent?.current_belt})
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>Orang Tua:</span>
                <span className="font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                  {quickPayStudent?.parent_name || '-'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className={fieldWrap}>
                <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                  Nominal Dibayar (Rp) *
                </label>
                <input
                  type="number"
                  required
                  className={inputClass}
                  style={neuInputStyle}
                  value={quickPayAmount}
                  onChange={(e) => setQuickPayAmount(Number(e.target.value))}
                />
              </div>

              <div className={fieldWrap}>
                <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                  Metode Pembayaran *
                </label>
                <select
                  className={inputClass}
                  style={neuInputStyle}
                  value={quickPayMethod}
                  onChange={(e) => setQuickPayMethod(e.target.value as 'transfer' | 'tunai' | 'qris')}
                >
                  <option value="transfer">Transfer Bank (JAGO)</option>
                  <option value="tunai">Tunai / Cash</option>
                  <option value="qris">QRIS Dojo</option>
                </select>
              </div>
            </div>

            <div className={fieldWrap}>
              <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                Tanggal Pelunasan *
              </label>
              <input
                type="date"
                required
                className={inputClass}
                style={neuInputStyle}
                value={quickPayDate}
                onChange={(e) => setQuickPayDate(e.target.value)}
              />
            </div>

            <div className={fieldWrap}>
              <label className={labelClass} style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                Catatan Transaksi (Opsional)
              </label>
              <input
                type="text"
                className={inputClass}
                style={neuInputStyle}
                placeholder="mis. Bukti transfer WA terlampir"
                value={quickPayNotes}
                onChange={(e) => setQuickPayNotes(e.target.value)}
              />
            </div>

            <div className="text-[11px] p-3 rounded-2xl border border-[var(--neu-border)]"
              style={{ background: 'var(--neu-surface-low)', color: 'var(--md-sys-color-on-surface-variant)' }}>
              ℹ️ Pelunasan ini otomatis dicatat ke dalam Jurnal Pemasukan Kas Dojo dan mengirim notifikasi ke akun orang tua.
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-[var(--neu-border)]">
              <button
                type="button"
                onClick={() => setQuickPayOpen(false)}
                className="apple-btn-secondary px-5 py-2.5 text-sm cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="apple-btn px-5 py-2.5 text-sm font-semibold cursor-pointer"
              >
                Konfirmasi Lunas &amp; Catat Kas
              </button>
            </div>
          </form>
        </M3Dialog>

        {/* Floating Toast Notification Container */}
        <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto p-4 rounded-2xl shadow-2xl border backdrop-blur-md flex items-start gap-3 transition-all duration-300 transform translate-y-0 ${
                toast.type === 'success'
                  ? 'bg-slate-900/95 text-white border-emerald-500/50 shadow-emerald-950/40'
                  : toast.type === 'error'
                  ? 'bg-slate-900/95 text-white border-red-500/50 shadow-red-950/40'
                  : toast.type === 'warning'
                  ? 'bg-slate-900/95 text-white border-amber-500/50 shadow-amber-950/40'
                  : 'bg-slate-900/95 text-white border-blue-500/50 shadow-blue-950/40'
              }`}
            >
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0 ${
                toast.type === 'success'
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : toast.type === 'error'
                  ? 'bg-red-500/20 text-red-400'
                  : toast.type === 'warning'
                  ? 'bg-amber-500/20 text-amber-400'
                  : 'bg-blue-500/20 text-blue-400'
              }`}>
                {toast.icon}
              </div>
              <div className="flex-1 min-w-0">
                <h5 className="text-xs font-bold leading-tight tracking-wide">{toast.title}</h5>
                <p className="text-[11px] text-slate-300 mt-0.5 leading-snug break-words">{toast.message}</p>
              </div>
              <button
                onClick={() => dismissToast(toast.id)}
                className="text-slate-400 hover:text-white text-xs font-bold p-1 rounded-md transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      </div>
    </Navigation>
  );
}
