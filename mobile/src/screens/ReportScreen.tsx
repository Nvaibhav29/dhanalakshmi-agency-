// src/screens/ReportScreen.tsx
import React, { useState, useCallback, useRef } from 'react';
import {
  View, Text, ScrollView, StyleSheet, ActivityIndicator,
  TouchableOpacity, Modal, TextInput, Alert, RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import { colors } from '../theme/colors';

const LAST_EXPORT_KEY = 'last_weekly_export_date';
const CSV_FILE_PATH   = FileSystem.documentDirectory + 'collectpro_paid_bills.csv';
const CSV_HEADER      = 'Bill No,Store Name,Store Code,Total Amount,Paid Amount,Bill Date,Cleared Date\n';

// ─── Weekly CSV auto-append ──────────────────────────────────────────────────
export async function runWeeklyExportIfDue() {
  try {
    const last = await AsyncStorage.getItem(LAST_EXPORT_KEY);
    const lastDate = last ? new Date(last) : new Date(0);
    const now = new Date();
    const daysDiff = (now.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24);
    if (daysDiff < 7) return; // not due yet

    // Fetch bills cleared since last export
    const from = last || '2000-01-01';
    const { data: bills } = await supabase
      .from('bills')
      .select('bill_no, total_amount, paid_amount, bill_date, created_at, stores(name,store_code)')
      .eq('status', 'paid')
      .gte('created_at', from)
      .order('created_at', { ascending: true });

    if (!bills || bills.length === 0) {
      await AsyncStorage.setItem(LAST_EXPORT_KEY, now.toISOString());
      return;
    }

    // Check if file exists
    const fileInfo = await FileSystem.getInfoAsync(CSV_FILE_PATH);
    let existing = '';
    if (fileInfo.exists) {
      existing = await FileSystem.readAsStringAsync(CSV_FILE_PATH);
    } else {
      existing = CSV_HEADER;
    }

    // Append new rows
    const newRows = bills.map((b: any) => {
      const store = b.stores as any;
      const clearedDate = b.created_at ? b.created_at.split('T')[0] : '';
      return [
        b.bill_no,
        `"${store?.name || ''}"`,
        store?.store_code || '',
        b.total_amount,
        b.paid_amount,
        b.bill_date,
        clearedDate,
      ].join(',');
    }).join('\n') + '\n';

    await FileSystem.writeAsStringAsync(CSV_FILE_PATH, existing + newRows);
    await AsyncStorage.setItem(LAST_EXPORT_KEY, now.toISOString());
  } catch (e) {
    console.warn('Weekly export error:', e);
  }
}

// ─── Main Component ──────────────────────────────────────────────────────────
export default function ReportScreen({ isOwner = false }: { isOwner?: boolean }) {
  const [tab,          setTab]          = useState<'daily' | 'paid'>('daily');

  // Daily report state
  const [loading,      setLoading]      = useState(true);
  const [refreshing,   setRefreshing]   = useState(false);
  const [collections,  setCollections]  = useState<any[]>([]);
  const [colSearch,    setColSearch]    = useState('');
  const [stats, setStats] = useState({ visited: 0, collected: 0, pendingBills: 0, billsCleared: 0, totalDiscount: 0, netCash: 0 });
  // Owner: edit/delete collection
  const [editCol,      setEditCol]      = useState<any>(null);
  const [editAmt,      setEditAmt]      = useState('');
  const [editDisc,     setEditDisc]     = useState('');
  const [editSaving,   setEditSaving]   = useState(false);
  const [delCol,       setDelCol]       = useState<any>(null);
  const [deleting,     setDeleting]     = useState(false);
  const [selectedDate, setSelectedDate] = useState(() => {
    const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    return ist.toISOString().split('T')[0];
  });

  // Paid bills state
  const [paidLoading,  setPaidLoading]  = useState(false);
  const [paidBills,    setPaidBills]    = useState<any[]>([]);
  const [fromDate,     setFromDate]     = useState(() => {
    const d = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    d.setDate(1); // first of current month
    return d.toISOString().split('T')[0];
  });
  const [toDate,       setToDate]       = useState(() => {
    const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
    return ist.toISOString().split('T')[0];
  });
  const [expanded,     setExpanded]     = useState<Set<string>>(new Set());
  const [histData,     setHistData]     = useState<Record<string, any[]>>({});
  const [exporting,    setExporting]    = useState(false);
  const [cashSubmitted, setCashSubmitted] = useState(false);

  const todayIST = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split('T')[0];

  // ── Load daily report ────────────────────────────────────────────────────
  const loadDaily = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // Owner: all employees; Employee: own collections only
    let colQuery = supabase.from('collections').select('*,stores(name)')
      .gte('collected_at', selectedDate + 'T00:00:00+05:30')
      .lte('collected_at', selectedDate + 'T23:59:59+05:30')
      .order('collected_at', { ascending: false });
    if (!isOwner) colQuery = colQuery.eq('employee_id', user.id);

    const [colRes, billsRes] = await Promise.all([
      colQuery,
      supabase.from('bills').select('id').neq('status', 'paid'),
    ]);
    const cols = colRes.data || [];
    setCollections(cols);
    const total     = cols.reduce((s: number, c: any) => s + (c.amount_collected || 0), 0);
    const totalDisc = cols.reduce((s: number, c: any) => s + (c.discount || 0), 0);
    const visited   = new Set(cols.map((c: any) => c.store_id)).size;
    // Count bills that are now fully paid among today's collected bills
    const billIds   = [...new Set(cols.map((c: any) => c.bill_id))];
    let billsCleared = 0;
    if (billIds.length > 0) {
      const { data: clearedBills } = await supabase.from('bills').select('id').eq('status', 'paid').in('id', billIds);
      billsCleared = (clearedBills || []).length;
    }
    setStats({ visited, collected: total, pendingBills: (billsRes.data || []).length, billsCleared, totalDiscount: totalDisc, netCash: total - totalDisc });
    setLoading(false);
  };

  useFocusEffect(useCallback(() => {
    setLoading(true);
    const init = async () => {
      const submitted = await AsyncStorage.getItem('cash_submitted_date');
      const today = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split('T')[0];
      setCashSubmitted(submitted === today);
      await loadDaily();
    };
    init();
    runWeeklyExportIfDue();
  }, [selectedDate, tab]));

  const onRefresh = async () => { setRefreshing(true); await loadDaily(); setRefreshing(false); };

  // ── Recalculate bill after edit/delete ───────────────────────────────────
  const recalcBill = async (billId: string) => {
    const { data: cols } = await supabase.from('collections').select('amount_collected').eq('bill_id', billId);
    const totalPaid = (cols || []).reduce((s: number, c: any) => s + (c.amount_collected || 0), 0);
    const { data: bill } = await supabase.from('bills').select('total_amount').eq('id', billId).single();
    const totalAmount = bill?.total_amount || 0;
    const balance = Math.max(0, totalAmount - totalPaid);
    const status = totalPaid >= totalAmount ? 'paid' : totalPaid > 0 ? 'partial' : 'pending';
    await supabase.from('bills').update({ paid_amount: totalPaid, balance, status }).eq('id', billId);
  };

  // ── Owner: save edit ──────────────────────────────────────────────────────
  const saveEdit = async () => {
    if (!editCol) return;
    const amt = parseFloat(editAmt);
    const disc = parseFloat(editDisc) || 0;
    if (isNaN(amt) || amt <= 0) { Alert.alert('Error', 'Enter a valid amount'); return; }
    // Prevent overpayment: check bill total
    const { data: bill } = await supabase.from('bills').select('total_amount').eq('id', editCol.bill_id).single();
    const billTotal = bill?.total_amount || 0;
    if (amt > billTotal) { Alert.alert('Error', `Amount ₹${amt} exceeds bill total ₹${billTotal}`); return; }
    setEditSaving(true);
    const { error } = await supabase.from('collections').update({ amount_collected: amt, discount: disc }).eq('id', editCol.id);
    if (error) { Alert.alert('Error', error.message); setEditSaving(false); return; }
    await recalcBill(editCol.bill_id);
    setEditCol(null); setEditSaving(false);
    setLoading(true); await loadDaily();
  };

  // ── Owner: delete collection ──────────────────────────────────────────────
  const confirmDelete = async () => {
    if (!delCol) return;
    setDeleting(true);
    const { error } = await supabase.from('collections').delete().eq('id', delCol.id);
    if (error) { Alert.alert('Error', error.message); setDeleting(false); return; }
    await recalcBill(delCol.bill_id);
    setDelCol(null); setDeleting(false);
    setLoading(true); await loadDaily();
  };

  // ── Load paid bills ──────────────────────────────────────────────────────
  const loadPaidBills = async () => {
    setPaidLoading(true);
    const { data } = await supabase
      .from('bills')
      .select('id,bill_no,bill_date,total_amount,paid_amount,created_at,stores(name,store_code)')
      .eq('status', 'paid')
      .gte('created_at', fromDate + 'T00:00:00+05:30')
      .lte('created_at', toDate   + 'T23:59:59+05:30')
      .order('created_at', { ascending: false });
    setPaidBills(data || []);
    setExpanded(new Set());
    setHistData({});
    setPaidLoading(false);
  };

  // ── Load payment history for a bill ─────────────────────────────────────
  const loadHistory = async (billId: string) => {
    if (histData[billId]) {
      // toggle collapse
      setExpanded(prev => {
        const n = new Set(prev);
        n.has(billId) ? n.delete(billId) : n.add(billId);
        return n;
      });
      return;
    }
    const { data } = await supabase
      .from('collections')
      .select('amount_collected,collected_at,profiles(name)')
      .eq('bill_id', billId)
      .order('collected_at', { ascending: true });
    setHistData(prev => ({ ...prev, [billId]: data || [] }));
    setExpanded(prev => new Set([...prev, billId]));
  };

  // ── Share CSV file ───────────────────────────────────────────────────────
  const shareFile = async () => {
    setExporting(true);
    try {
      // Force run export now (adds any newly cleared bills)
      const { data: bills } = await supabase
        .from('bills')
        .select('bill_no,total_amount,paid_amount,bill_date,created_at,stores(name,store_code)')
        .eq('status', 'paid')
        .order('created_at', { ascending: true });

      if (bills && bills.length > 0) {
        const rows = bills.map((b: any) => {
          const store = b.stores as any;
          return [b.bill_no, `"${store?.name || ''}"`, store?.store_code || '', b.total_amount, b.paid_amount, b.bill_date, b.created_at?.split('T')[0] || ''].join(',');
        }).join('\n');
        await FileSystem.writeAsStringAsync(CSV_FILE_PATH, CSV_HEADER + rows + '\n');
      }

      const fileInfo = await FileSystem.getInfoAsync(CSV_FILE_PATH);
      if (!fileInfo.exists) { Alert.alert('No data', 'No paid bills to export yet'); setExporting(false); return; }

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(CSV_FILE_PATH, { mimeType: 'text/csv', dialogTitle: 'Save / Share Paid Bills Record' });
      } else {
        Alert.alert('File saved', `Saved at:\n${CSV_FILE_PATH}`);
      }
    } catch (e: any) { Alert.alert('Error', e.message); }
    setExporting(false);
  };

  const fmtINR  = (n: number) => '₹' + Number(n).toLocaleString('en-IN');
  const fmtDate = (d: string) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—';
  const fmtTime = (d: string) => new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
  const changeDate = (days: number) => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + days);
    setSelectedDate(d.toISOString().split('T')[0]);
  };

  const submitCash = async () => {
    Alert.alert(
      '💵 Submit Cash',
      `Submit today's collection of ${fmtINR(stats.collected)}?\n\nThis will lock new collections until midnight.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: '✓ Submit', onPress: async () => {
          const today = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split('T')[0];
          await AsyncStorage.setItem('cash_submitted_date', today);
          setCashSubmitted(true);
          Alert.alert('✅ Submitted', `₹${fmtINR(stats.collected)} marked as submitted.\nCollections locked until midnight.`);
        }}
      ]
    );
  };

  return (
    <View style={s.root}>
      {/* Tab switcher */}
      <View style={s.tabRow}>
        <TouchableOpacity style={[s.tabBtn, tab === 'daily' && s.tabBtnActive]} onPress={() => setTab('daily')}>
          <Text style={[s.tabBtnText, tab === 'daily' && s.tabBtnActiveText]}>📅 Daily Report</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[s.tabBtn, tab === 'paid' && s.tabBtnActive]} onPress={() => setTab('paid')}>
          <Text style={[s.tabBtnText, tab === 'paid' && s.tabBtnActiveText]}>✅ Paid Bills</Text>
        </TouchableOpacity>
      </View>

      {/* ── DAILY REPORT TAB ── */}
      {tab === 'daily' && (
        <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} />}>
          <View style={s.datePicker}>
            <TouchableOpacity style={s.arrow} onPress={() => changeDate(-1)}><Text style={s.arrowText}>‹</Text></TouchableOpacity>
            <Text style={s.dateText}>{new Date(selectedDate).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</Text>
            <TouchableOpacity style={s.arrow} onPress={() => changeDate(1)}><Text style={s.arrowText}>›</Text></TouchableOpacity>
          </View>

          {loading ? <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} /> : <>
            <View style={s.statsGrid}>
              <StatCard icon="🏪" label="Stores Visited"   value={String(stats.visited)}      color={colors.accent}  />
              <StatCard icon="💰" label="Collected"        value={fmtINR(stats.collected)}    color={colors.success} />
              <StatCard icon="📋" label="Pending Bills"    value={String(stats.pendingBills)}  color={colors.warning} />
              <StatCard icon="✅" label="Bills Cleared"    value={String(stats.billsCleared)}  color={colors.purple}  />
            </View>
            <View style={s.section}>
              <Text style={s.sectionTitle}>Collections</Text>
              {/* Search collections */}
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgInput, borderRadius: 12, paddingHorizontal: 12, height: 42, borderWidth: 1, borderColor: colors.border, marginBottom: 10 }}>
                <Text style={{ fontSize: 14, marginRight: 8 }}>🔍</Text>
                <TextInput
                  style={{ flex: 1, color: colors.text, fontSize: 13 }}
                  placeholder="Search store..."
                  placeholderTextColor={colors.textDim}
                  value={colSearch}
                  onChangeText={setColSearch}
                />
              </View>
              {(colSearch ? collections.filter(c => (c.stores as any)?.name?.toLowerCase().includes(colSearch.toLowerCase())) : collections).length === 0
                ? <View style={s.empty}><Text style={s.emptyIcon}>📭</Text><Text style={s.emptyText}>No collections on this date</Text></View>
                : (colSearch ? collections.filter(c => (c.stores as any)?.name?.toLowerCase().includes(colSearch.toLowerCase())) : collections).map((c, i) => (
                  <View key={i} style={s.colCard}>
                    <View style={s.colIcon}><Text style={s.colIconText}>💵</Text></View>
                    <View style={s.colBody}>
                      <Text style={s.colStore}>{(c.stores as any)?.name || 'Unknown'}</Text>
                      <Text style={s.colTime}>{fmtTime(c.collected_at)}</Text>
                      {(c.discount > 0) && <Text style={{ fontSize: 11, color: colors.warning, marginTop: 1 }}>Disc: {fmtINR(c.discount)}</Text>}
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Text style={s.colAmt}>{fmtINR(c.amount_collected)}</Text>
                      {isOwner && (
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <TouchableOpacity onPress={() => { setEditCol(c); setEditAmt(String(c.amount_collected)); setEditDisc(String(c.discount || 0)); }}>
                            <Text style={{ fontSize: 16 }}>✏️</Text>
                          </TouchableOpacity>
                          <TouchableOpacity onPress={() => setDelCol(c)}>
                            <Text style={{ fontSize: 16 }}>🗑️</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  </View>
                ))
              }
            </View>
            {collections.length > 0 && (
              <>
                {/* 3-column totals bar */}
                <View style={s.totalCard}>
                  <View style={{ alignItems: 'center', flex: 1 }}>
                    <Text style={s.totalLabel}>Total Collected</Text>
                    <Text style={s.totalVal}>{fmtINR(stats.collected)}</Text>
                  </View>
                  <View style={{ width: 1, backgroundColor: 'rgba(255,255,255,0.1)' }} />
                  <View style={{ alignItems: 'center', flex: 1 }}>
                    <Text style={[s.totalLabel, { color: colors.warning }]}>Discount</Text>
                    <Text style={[s.totalVal, { fontSize: 18, color: colors.warning }]}>{fmtINR(stats.totalDiscount)}</Text>
                  </View>
                  <View style={{ width: 1, backgroundColor: 'rgba(255,255,255,0.1)' }} />
                  <View style={{ alignItems: 'center', flex: 1 }}>
                    <Text style={[s.totalLabel, { color: colors.success }]}>Net Cash</Text>
                    <Text style={[s.totalVal, { fontSize: 18, color: colors.success }]}>{fmtINR(stats.netCash)}</Text>
                  </View>
                </View>
              </>
            )}

            {/* Submit Cash — only for employee, only for today */}
            {!isOwner && collections.length > 0 && selectedDate === todayIST && (
              cashSubmitted
                ? <View style={s.submittedBadge}>
                    <Text style={s.submittedIcon}>✅</Text>
                    <Text style={s.submittedText}>Cash Submitted for Today</Text>
                  </View>
                : <TouchableOpacity style={s.submitCashBtn} onPress={submitCash}>
                    <Text style={s.submitCashText}>💵 Submit Cash</Text>
                  </TouchableOpacity>
            )}
          </>}
          <View style={{ height: 40 }} />
        </ScrollView>
      )}

      {/* ── PAID BILLS TAB ── */}
      {tab === 'paid' && (
        <View style={{ flex: 1 }}>
          {/* Date range picker */}
          <View style={s.rangeCard}>
            <View style={s.rangeRow}>
              <View style={s.rangeField}>
                <Text style={s.rangeLabel}>FROM</Text>
                <TextInput style={s.rangeInput} value={fromDate} onChangeText={setFromDate} placeholder="YYYY-MM-DD" placeholderTextColor={colors.textDim} />
              </View>
              <Text style={s.rangeSep}>→</Text>
              <View style={s.rangeField}>
                <Text style={s.rangeLabel}>TO</Text>
                <TextInput style={s.rangeInput} value={toDate} onChangeText={setToDate} placeholder="YYYY-MM-DD" placeholderTextColor={colors.textDim} />
              </View>
            </View>
            <View style={s.rangeActions}>
              <TouchableOpacity style={s.loadBtn} onPress={loadPaidBills} disabled={paidLoading}>
                {paidLoading ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.loadBtnText}>🔍 Load</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={s.exportBtn} onPress={shareFile} disabled={exporting}>
                {exporting ? <ActivityIndicator color={colors.accent} size="small" /> : <Text style={s.exportBtnText}>📊 Export All</Text>}
              </TouchableOpacity>
            </View>
          </View>

          {/* Results count */}
          {paidBills.length > 0 && (
            <View style={s.resultBar}>
              <Text style={s.resultText}>{paidBills.length} bills cleared in this range</Text>
              <Text style={s.resultAmt}>{fmtINR(paidBills.reduce((s, b) => s + Number(b.total_amount), 0))}</Text>
            </View>
          )}

          <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 8, paddingBottom: 80 }}>
            {paidBills.length === 0 && !paidLoading && (
              <View style={s.empty}>
                <Text style={s.emptyIcon}>📂</Text>
                <Text style={s.emptyText}>Select a date range and tap Load</Text>
              </View>
            )}
            {paidBills.map((bill) => {
              const store = bill.stores as any;
              const isExpanded = expanded.has(bill.id);
              const hist = histData[bill.id] || [];
              return (
                <View key={bill.id} style={s.paidCard}>
                  <View style={s.paidHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.paidBillNo}>{bill.bill_no}</Text>
                      <Text style={s.paidStore}>{store?.name}</Text>
                      <Text style={s.paidCode}>{store?.store_code}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <View style={s.clearedBadge}><Text style={s.clearedBadgeText}>✓ Cleared</Text></View>
                      <Text style={s.paidAmt}>{fmtINR(bill.total_amount)}</Text>
                      <Text style={s.paidDate}>{fmtDate(bill.created_at)}</Text>
                    </View>
                  </View>
                  <TouchableOpacity style={s.histBtn} onPress={() => loadHistory(bill.id)}>
                    <Text style={s.histBtnText}>{isExpanded ? '▲ Hide History' : '▼ View Payment History'}</Text>
                  </TouchableOpacity>
                  {isExpanded && (
                    <View style={s.histList}>
                      {hist.length === 0
                        ? <ActivityIndicator color={colors.accent} />
                        : hist.map((h, i) => (
                          <View key={i} style={s.histRow}>
                            <View>
                              <Text style={s.histPart}>Part {i + 1}</Text>
                              <Text style={s.histDate}>{fmtDate(h.collected_at)} · {fmtTime(h.collected_at)}</Text>
                              <Text style={s.histBy}>By: {(h.profiles as any)?.name || '—'}</Text>
                            </View>
                            <Text style={s.histAmt}>{fmtINR(h.amount_collected)}</Text>
                          </View>
                        ))
                      }
                    </View>
                  )}
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* ── EDIT COLLECTION MODAL (Owner) ── */}
      <Modal visible={!!editCol} animationType="slide" transparent onRequestClose={() => setEditCol(null)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <View style={{ backgroundColor: colors.bgCard, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 }}>
            <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text, marginBottom: 4 }}>✏️ Edit Collection</Text>
            <Text style={{ fontSize: 13, color: colors.textMuted, marginBottom: 16 }}>{(editCol?.stores as any)?.name || ''}</Text>
            <Text style={{ fontSize: 10, color: colors.textDim, fontWeight: '600', letterSpacing: 1, marginBottom: 6 }}>AMOUNT COLLECTED</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgInput, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, height: 50, marginBottom: 12 }}>
              <Text style={{ color: colors.textMuted, fontSize: 18, marginRight: 8 }}>₹</Text>
              <TextInput style={{ flex: 1, color: colors.text, fontSize: 18, fontWeight: '700' }} value={editAmt} onChangeText={setEditAmt} keyboardType="decimal-pad" />
            </View>
            <Text style={{ fontSize: 10, color: colors.textDim, fontWeight: '600', letterSpacing: 1, marginBottom: 6 }}>DISCOUNT (optional)</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgInput, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, height: 50, marginBottom: 20 }}>
              <Text style={{ color: colors.textMuted, fontSize: 18, marginRight: 8 }}>₹</Text>
              <TextInput style={{ flex: 1, color: colors.text, fontSize: 18, fontWeight: '700' }} value={editDisc} onChangeText={setEditDisc} keyboardType="decimal-pad" />
            </View>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <TouchableOpacity onPress={() => setEditCol(null)} style={{ flex: 1, height: 50, borderRadius: 14, backgroundColor: colors.bgInput, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={saveEdit} disabled={editSaving} style={{ flex: 2, height: 50, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', opacity: editSaving ? 0.6 : 1 }}>
                {editSaving ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>Save Changes</Text>}
              </TouchableOpacity>
            </View>
            <View style={{ height: 20 }} />
          </View>
        </View>
      </Modal>

      {/* ── DELETE COLLECTION CONFIRM (Owner) ── */}
      <Modal visible={!!delCol} animationType="fade" transparent onRequestClose={() => setDelCol(null)}>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.6)', padding: 24 }}>
          <View style={{ backgroundColor: colors.bgCard, borderRadius: 20, padding: 24, width: '100%', borderWidth: 1, borderColor: colors.border }}>
            <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text, marginBottom: 8 }}>🗑️ Delete Collection?</Text>
            <Text style={{ fontSize: 14, color: colors.textMuted, marginBottom: 6 }}>{(delCol?.stores as any)?.name || ''}</Text>
            <Text style={{ fontSize: 22, fontWeight: '800', color: colors.danger, marginBottom: 8 }}>₹{delCol ? Number(delCol.amount_collected).toLocaleString('en-IN') : ''}</Text>
            <Text style={{ fontSize: 13, color: colors.textMuted, marginBottom: 20 }}>Bill balance will be recalculated automatically.</Text>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <TouchableOpacity onPress={() => setDelCol(null)} style={{ flex: 1, height: 48, borderRadius: 12, backgroundColor: colors.bgInput, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={confirmDelete} disabled={deleting} style={{ flex: 1, height: 48, borderRadius: 12, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', opacity: deleting ? 0.6 : 1 }}>
                {deleting ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '700' }}>Delete</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function StatCard({ icon, label, value, color }: any) {
  return (
    <View style={[rs.statCard, { borderColor: color + '33' }]}>
      <Text style={rs.statIcon}>{icon}</Text>
      <Text style={[rs.statVal, { color }]}>{value}</Text>
      <Text style={rs.statLabel}>{label}</Text>
    </View>
  );
}

const rs = StyleSheet.create({
  statCard:  { flex: 1, backgroundColor: colors.bgCard, borderRadius: 16, padding: 14, alignItems: 'center', borderWidth: 1 },
  statIcon:  { fontSize: 22, marginBottom: 6 },
  statVal:   { fontSize: 17, fontWeight: '800' },
  statLabel: { fontSize: 10, color: colors.textMuted, marginTop: 2, textAlign: 'center' },
});

const s = StyleSheet.create({
  root:         { flex: 1, backgroundColor: colors.bg },

  // Tabs
  tabRow:       { flexDirection: 'row', margin: 16, gap: 10 },
  tabBtn:       { flex: 1, height: 44, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  tabBtnActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabBtnText:   { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  tabBtnActiveText: { color: '#fff' },

  // Daily
  datePicker:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 8 },
  arrow:        { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.bgCard, alignItems: 'center', justifyContent: 'center' },
  arrowText:    { color: colors.text, fontSize: 22, fontWeight: '700' },
  dateText:     { fontSize: 15, fontWeight: '700', color: colors.text },
  statsGrid:    { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, paddingBottom: 10, gap: 10 },
  section:      { paddingHorizontal: 16, marginBottom: 16 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 12 },
  colCard:      { backgroundColor: colors.bgCard, borderRadius: 14, padding: 14, marginBottom: 8, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  colIcon:      { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  colIconText:  { fontSize: 18 },
  colBody:      { flex: 1 },
  colStore:     { fontSize: 14, fontWeight: '700', color: colors.text },
  colTime:      { fontSize: 12, color: colors.textDim, marginTop: 2 },
  colAmt:       { fontSize: 16, fontWeight: '800', color: colors.success },
  totalCard:    { margin: 16, backgroundColor: colors.bgCard, borderRadius: 16, padding: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  totalLabel:   { fontSize: 11, color: colors.textMuted, fontWeight: '600', marginBottom: 4, textAlign: 'center' },
  totalVal:     { fontSize: 20, fontWeight: '800', color: colors.text, textAlign: 'center' },

  submitCashBtn:  { marginHorizontal: 16, marginBottom: 8, backgroundColor: colors.accent, borderRadius: 16, height: 54, alignItems: 'center', justifyContent: 'center' },
  submitCashText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  submittedBadge: { marginHorizontal: 16, marginBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: colors.successSoft, borderRadius: 16, height: 54, borderWidth: 1, borderColor: colors.success + '55' },
  submittedIcon:  { fontSize: 20 },
  submittedText:  { fontSize: 15, fontWeight: '700', color: colors.success },

  // Paid bills
  rangeCard:    { marginHorizontal: 16, marginBottom: 8, backgroundColor: colors.bgCard, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.border },
  rangeRow:     { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  rangeField:   { flex: 1 },
  rangeLabel:   { fontSize: 10, color: colors.textDim, fontWeight: '600', letterSpacing: 1, marginBottom: 4 },
  rangeInput:   { backgroundColor: colors.bgInput, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, height: 42, color: colors.text, fontSize: 14 },
  rangeSep:     { fontSize: 18, color: colors.textMuted, marginTop: 16 },
  rangeActions: { flexDirection: 'row', gap: 10 },
  loadBtn:      { flex: 1, height: 44, backgroundColor: colors.accent, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  loadBtnText:  { color: '#fff', fontWeight: '700', fontSize: 14 },
  exportBtn:    { flex: 1, height: 44, backgroundColor: colors.accentSoft, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.accent + '44' },
  exportBtnText:{ color: colors.accent, fontWeight: '700', fontSize: 14 },

  resultBar:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 16, marginBottom: 4 },
  resultText:   { fontSize: 12, color: colors.textMuted },
  resultAmt:    { fontSize: 13, fontWeight: '700', color: colors.success },

  paidCard:     { backgroundColor: colors.bgCard, borderRadius: 16, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
  paidHeader:   { flexDirection: 'row', marginBottom: 12 },
  paidBillNo:   { fontSize: 15, fontWeight: '800', color: colors.accent, fontFamily: 'monospace' },
  paidStore:    { fontSize: 14, fontWeight: '600', color: colors.text, marginTop: 2 },
  paidCode:     { fontSize: 11, color: colors.textDim, fontFamily: 'monospace' },
  clearedBadge: { backgroundColor: colors.successSoft, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3, marginBottom: 4 },
  clearedBadgeText: { fontSize: 11, color: colors.success, fontWeight: '700' },
  paidAmt:      { fontSize: 16, fontWeight: '800', color: colors.text },
  paidDate:     { fontSize: 11, color: colors.textMuted },
  histBtn:      { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10, alignItems: 'center' },
  histBtnText:  { fontSize: 12, color: colors.accent, fontWeight: '600' },
  histList:     { marginTop: 10, gap: 8 },
  histRow:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.bgInput, borderRadius: 10, padding: 10 },
  histPart:     { fontSize: 12, fontWeight: '700', color: colors.text },
  histDate:     { fontSize: 11, color: colors.textMuted },
  histBy:       { fontSize: 11, color: colors.textDim },
  histAmt:      { fontSize: 14, fontWeight: '800', color: colors.success },

  empty:        { backgroundColor: colors.bgCard, borderRadius: 14, padding: 32, alignItems: 'center', margin: 16 },
  emptyIcon:    { fontSize: 32, marginBottom: 8 },
  emptyText:    { color: colors.textMuted, textAlign: 'center', fontSize: 14 },
});
