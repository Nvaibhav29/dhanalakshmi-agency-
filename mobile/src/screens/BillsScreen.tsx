// src/screens/BillsScreen.tsx
import React, { useState, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  TextInput, ScrollView, Modal, ActivityIndicator, Alert,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import { colors } from '../theme/colors';

type Bill  = { id: string; bill_no: string; bill_date: string; total_amount: number; paid_amount: number; balance: number; status: string; stores: { name: string } | null; };
type Store = { id: string; name: string; route: string; };

export default function BillsScreen({ isOwner = false }: { isOwner?: boolean }) {
  const insets = useSafeAreaInsets();
  const [bills,        setBills]        = useState<Bill[]>([]);
  const [filtered,     setFiltered]     = useState<Bill[]>([]);
  const [search,       setSearch]       = useState('');
  const [statusFilter, setStatusFilter] = useState('Not Paid');
  const [loading,      setLoading]      = useState(true);
  const [historyBill,  setHistoryBill]  = useState<Bill | null>(null);
  const [history,      setHistory]      = useState<any[]>([]);
  const [histLoading,  setHistLoading]  = useState(false);
  const [addModal,     setAddModal]     = useState(false);
  const [stores,       setStores]       = useState<Store[]>([]);
  const [saving,       setSaving]       = useState(false);
  // Owner: edit + delete
  const [editBill,     setEditBill]     = useState<Bill | null>(null);
  const [editForm,     setEditForm]     = useState({ bill_no: '', bill_date: '', total_amount: '' });
  const [editSaving,   setEditSaving]   = useState(false);
  const [delBill,      setDelBill]      = useState<Bill | null>(null);
  const [deleting,     setDeleting]     = useState(false);

  // ✅ Fix 2: Add Bill form with store search + route filter
  const [form,          setForm]          = useState({ bill_no: '', bill_date: new Date().toISOString().split('T')[0], store_id: '', total_amount: '' });
  const [storeSearch,   setStoreSearch]   = useState('');
  const [storeRoute,    setStoreRoute]    = useState('All');
  const [routes,        setRoutes]        = useState<string[]>([]);
  const [filteredStores, setFilteredStores] = useState<Store[]>([]);

  const load = async () => {
    // IST today midnight
    const todayIST   = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().split('T')[0];
    const todayStart = todayIST + 'T00:00:00+05:30';

    // Step 1: active bills + today's collections + stores in parallel
    const [activeRes, todayColRes, storesRes] = await Promise.all([
      supabase.from('bills').select('*,stores(name)').neq('status', 'paid').order('bill_date', { ascending: false }),
      // Use collections table (has collected_at) to find bills cleared today
      supabase.from('collections').select('bill_id').gte('collected_at', todayStart),
      supabase.from('stores').select('id,name,route').eq('is_active', true).order('name'),
    ]);

    // Step 2: Get paid bill details for the ones collected today
    const todayBillIds = [...new Set((todayColRes.data || []).map((c: any) => c.bill_id))] as string[];
    let clearedToday: any[] = [];
    if (todayBillIds.length > 0) {
      const { data } = await supabase.from('bills').select('*,stores(name)').eq('status', 'paid').in('id', todayBillIds);
      clearedToday = data || [];
    }

    // Merge: active bills first, then today's cleared at bottom
    const billData  = [...(activeRes.data || []), ...clearedToday];
    const storeData = storesRes.data || [];
    setBills(billData);
    applyFilter(billData, search, statusFilter);
    setStores(storeData);
    setFilteredStores(storeData);
    const uniqueRoutes = [...new Set(storeData.map((s: any) => s.route).filter(Boolean))] as string[];
    setRoutes(uniqueRoutes);
    setLoading(false);
  };

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, []));

  const applyFilter = (list: Bill[], q: string, st: string) => {
    let r = list;
    const statusMap: Record<string, string> = { 'Not Paid': 'pending', 'Partial Paid': 'partial', 'Cleared': 'paid' };
    if (st !== 'All') r = r.filter(b => b.status === (statusMap[st] || st.toLowerCase()));
    if (q) r = r.filter(b => b.bill_no.toLowerCase().includes(q.toLowerCase()) || (b.stores?.name || '').toLowerCase().includes(q.toLowerCase()));
    setFiltered(r);
  };
  const onSearch = (q: string) => { setSearch(q); applyFilter(bills, q, statusFilter); };
  const onStatus = (st: string) => { setStatusFilter(st); applyFilter(bills, search, st); };

  const filterStores = (q: string, route: string) => {
    let r = stores;
    if (route !== 'All') r = r.filter(s => s.route === route);
    if (q) r = r.filter(s => s.name.toLowerCase().includes(q.toLowerCase()));
    setFilteredStores(r);
  };
  const onStoreSearch = (q: string) => { setStoreSearch(q); filterStores(q, storeRoute); };
  const onStoreRoute  = (r: string) => { setStoreRoute(r); filterStores(storeSearch, r); };

  const openHistory = async (bill: Bill) => {
    setHistoryBill(bill); setHistLoading(true);
    const { data } = await supabase.from('collections').select('amount_collected,collected_at,profiles(name)').eq('bill_id', bill.id).order('collected_at', { ascending: false });
    setHistory(data || []);
    setHistLoading(false);
  };

  const openAddModal = () => {
    setForm({ bill_no: '', bill_date: new Date().toISOString().split('T')[0], store_id: '', total_amount: '' });
    setStoreSearch(''); setStoreRoute('All'); setFilteredStores(stores);
    setAddModal(true);
  };

  const saveBill = async () => {
    if (!form.bill_no || !form.store_id || !form.total_amount) { Alert.alert('Error', 'Fill all required fields'); return; }
    setSaving(true);
    const { error } = await supabase.from('bills').insert({ bill_no: form.bill_no, bill_date: form.bill_date, store_id: form.store_id, total_amount: parseFloat(form.total_amount) });
    if (error) { Alert.alert('Error', error.message.includes('unique') ? 'Bill number already exists' : error.message); setSaving(false); return; }
    setAddModal(false);
    setSaving(false); load();
  };

  // Owner: save edit
  const saveEdit = async () => {
    if (!editBill || !editForm.bill_no || !editForm.total_amount) { Alert.alert('Error', 'Fill all required fields'); return; }
    setEditSaving(true);
    const total   = parseFloat(editForm.total_amount);
    const paid    = editBill.paid_amount || 0;
    const balance = Math.max(total - paid, 0);
    const status  = balance === 0 ? 'paid' : paid > 0 ? 'partial' : 'pending';
    const { error } = await supabase.from('bills').update({ bill_no: editForm.bill_no, bill_date: editForm.bill_date, total_amount: total, balance, status }).eq('id', editBill.id);
    setEditSaving(false);
    if (error) { Alert.alert('Error', error.message); return; }
    setEditBill(null); load();
  };

  // Owner: delete
  const confirmDelete = async () => {
    if (!delBill) return;
    setDeleting(true);
    await supabase.from('collections').delete().eq('bill_id', delBill.id);
    const { error } = await supabase.from('bills').delete().eq('id', delBill.id);
    setDeleting(false);
    if (error) { Alert.alert('Error', error.message); return; }
    setDelBill(null); load();
  };

  const statusColor = (s: string) => s === 'paid' ? colors.success : s === 'partial' ? colors.warning : colors.danger;
  const fmtINR  = (n: number) => '₹' + (n || 0).toLocaleString('en-IN');
  const fmtDate = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

  const renderBill = ({ item }: { item: Bill }) => (
    <View style={s.billCard}>
      <View style={s.billTop}>
        <Text style={s.billNo}>{item.bill_no}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={[s.badge, { backgroundColor: statusColor(item.status) + '22' }]}>
            <Text style={[s.badgeText, { color: statusColor(item.status) }]}>{item.status?.toUpperCase()}</Text>
          </View>
          {isOwner && (
            <>
              <TouchableOpacity onPress={() => { setEditBill(item); setEditForm({ bill_no: item.bill_no, bill_date: item.bill_date, total_amount: String(item.total_amount) }); }} style={s.iconBtn}>
                <Text style={{ color: colors.accent, fontSize: 14 }}>✏️</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setDelBill(item)} style={s.iconBtn}>
                <Text style={{ color: colors.danger, fontSize: 14 }}>🗑️</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
      <Text style={s.storeName}>{item.stores?.name || '—'}</Text>
      <Text style={s.billDate}>{fmtDate(item.bill_date)}</Text>
      <View style={s.billAmts}>
        <View><Text style={s.amtLabel}>TOTAL</Text><Text style={s.amtVal}>{fmtINR(item.total_amount)}</Text></View>
        <View><Text style={s.amtLabel}>PAID</Text><Text style={[s.amtVal, { color: colors.success }]}>{fmtINR(item.paid_amount)}</Text></View>
        <View><Text style={s.amtLabel}>BALANCE</Text><Text style={[s.amtVal, { color: item.balance > 0 ? colors.danger : colors.success }]}>{fmtINR(item.balance)}</Text></View>
      </View>
      <TouchableOpacity style={s.histBtn} onPress={() => openHistory(item)}>
        <Text style={s.histBtnText}>View History</Text>
      </TouchableOpacity>
    </View>
  );

  const selectedStore = stores.find(s => s.id === form.store_id);

  return (
    <View style={s.root}>
      {/* ✅ Fix 1: Proper search + filter spacing */}
      <View style={s.searchWrap}>
        <Text style={s.searchIcon}>🔍</Text>
        <TextInput style={s.searchInput} placeholder="Search bill no or store..." placeholderTextColor={colors.textDim} value={search} onChangeText={onSearch} />
      </View>
      <View style={s.filterScroll}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterRow}>
          {['All', 'Not Paid', 'Partial Paid', 'Cleared'].map(st => (
            <TouchableOpacity key={st} style={[s.filterChip, statusFilter === st && s.filterChipActive]} onPress={() => onStatus(st)}>
              <Text style={[s.filterChipText, statusFilter === st && { color: '#fff' }]}>{st}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {loading
        ? <View style={s.center}><ActivityIndicator color={colors.accent} /></View>
        : <FlatList data={filtered} keyExtractor={i => i.id} renderItem={renderBill} contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 80 }} />}

      <TouchableOpacity style={s.fab} onPress={openAddModal}>
        <Text style={s.fabText}>+ Add Bill</Text>
      </TouchableOpacity>

      {/* History Modal */}
      <Modal visible={!!historyBill} transparent animationType="slide" onRequestClose={() => setHistoryBill(null)}>
        <View style={s.overlay}>
          <View style={[s.modalCard, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={s.handle} />
            <Text style={s.modalTitle}>Payment History</Text>
            <Text style={s.modalSub}>{historyBill?.bill_no} · {historyBill?.stores?.name}</Text>
            <ScrollView>
              {histLoading ? <ActivityIndicator color={colors.accent} style={{ marginTop: 20 }} /> : history.length === 0
                ? <Text style={s.emptyText}>No payments recorded</Text>
                : history.map((h, i) => (
                  <View key={i} style={s.histRow}>
                    <View>
                      <Text style={s.histName}>{(h.profiles as any)?.name || 'Unknown'}</Text>
                      <Text style={s.histDate}>{fmtDate(h.collected_at)}</Text>
                    </View>
                    <Text style={s.histAmt}>{fmtINR(h.amount_collected)}</Text>
                  </View>
                ))}
            </ScrollView>
            <TouchableOpacity style={s.closeBtn} onPress={() => setHistoryBill(null)}>
              <Text style={s.closeBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ✅ Fix 2: Full-screen Add Bill Modal with store search + route filter */}
      <Modal visible={addModal} animationType="slide" onRequestClose={() => setAddModal(false)}>
        <KeyboardAvoidingView style={s.fullModal} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          {/* Header */}
          <View style={s.fullModalHeader}>
            <TouchableOpacity onPress={() => setAddModal(false)} style={s.backBtn}>
              <Text style={s.backBtnText}>✕</Text>
            </TouchableOpacity>
            <Text style={s.fullModalTitle}>Add New Bill</Text>
            <TouchableOpacity style={[s.saveBtnHeader, saving && { opacity: 0.6 }]} onPress={saveBill} disabled={saving}>
              {saving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.saveBtnHeaderText}>Save</Text>}
            </TouchableOpacity>
          </View>

          <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
            {/* Invoice No */}
            <Text style={s.label}>INVOICE NO *</Text>
            <TextInput style={[s.formInput, { marginBottom: 16 }]} placeholder="e.g. W08A500804" placeholderTextColor={colors.textDim}
              value={form.bill_no} onChangeText={v => setForm(p => ({ ...p, bill_no: v }))} autoCapitalize="characters" />

            {/* Bill Date */}
            <Text style={s.label}>BILL DATE</Text>
            <TextInput style={[s.formInput, { marginBottom: 16 }]} placeholder="YYYY-MM-DD" placeholderTextColor={colors.textDim}
              value={form.bill_date} onChangeText={v => setForm(p => ({ ...p, bill_date: v }))} />

            {/* Total Amount */}
            <Text style={s.label}>TOTAL AMOUNT *</Text>
            <TextInput style={[s.formInput, { marginBottom: 20 }]} placeholder="0.00" placeholderTextColor={colors.textDim}
              value={form.total_amount} onChangeText={v => setForm(p => ({ ...p, total_amount: v }))} keyboardType="decimal-pad" />

            {/* Store Search */}
            <Text style={s.label}>SELECT STORE *</Text>
            {selectedStore && (
              <View style={s.selectedStoreBadge}>
                <Text style={s.selectedStoreText}>✓ {selectedStore.name}</Text>
                <TouchableOpacity onPress={() => setForm(p => ({ ...p, store_id: '' }))}>
                  <Text style={s.clearStore}>✕</Text>
                </TouchableOpacity>
              </View>
            )}

            <View style={s.storeSearchWrap}>
              <Text style={s.searchIcon}>🔍</Text>
              <TextInput style={s.storeSearchInput} placeholder="Search store name..." placeholderTextColor={colors.textDim}
                value={storeSearch} onChangeText={onStoreSearch} />
            </View>

            {/* Route filter for stores */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }} contentContainerStyle={{ gap: 8, paddingRight: 4 }}>
              {['All', ...routes].map(r => (
                <TouchableOpacity key={r} style={[s.filterChip, storeRoute === r && s.filterChipActive]} onPress={() => onStoreRoute(r)}>
                  <Text style={[s.filterChipText, storeRoute === r && { color: '#fff' }]}>{r}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* Store list */}
            {filteredStores.map(st => (
              <TouchableOpacity key={st.id}
                style={[s.storePick, form.store_id === st.id && s.storePickActive]}
                onPress={() => setForm(p => ({ ...p, store_id: st.id }))}>
                <Text style={[s.storePickText, form.store_id === st.id && { color: '#fff', fontWeight: '700' }]}>{st.name}</Text>
                {st.route ? <Text style={[s.storePickRoute, form.store_id === st.id && { color: 'rgba(255,255,255,0.7)' }]}>{st.route}</Text> : null}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
      {/* Owner: Edit Modal */}
      {isOwner && (
        <Modal visible={!!editBill} transparent animationType="slide" onRequestClose={() => setEditBill(null)}>
          <View style={s.overlay}>
            <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':'height'}>
              <View style={[s.modalCard, { paddingBottom: Math.max(insets.bottom, 16) }]}>
                <View style={s.handle} />
                <Text style={s.modalTitle}>✏️ Edit Bill</Text>
                <Text style={s.label}>BILL NUMBER</Text>
                <TextInput style={[s.formInput, { marginBottom: 12 }]} value={editForm.bill_no} onChangeText={v => setEditForm(p => ({ ...p, bill_no: v }))} autoCapitalize="characters" placeholderTextColor={colors.textDim} />
                <Text style={s.label}>BILL DATE</Text>
                <TextInput style={[s.formInput, { marginBottom: 12 }]} value={editForm.bill_date} onChangeText={v => setEditForm(p => ({ ...p, bill_date: v }))} placeholder="YYYY-MM-DD" placeholderTextColor={colors.textDim} />
                <Text style={s.label}>TOTAL AMOUNT</Text>
                <TextInput style={[s.formInput, { marginBottom: 20 }]} value={editForm.total_amount} onChangeText={v => setEditForm(p => ({ ...p, total_amount: v }))} keyboardType="decimal-pad" placeholderTextColor={colors.textDim} />
                <TouchableOpacity style={[s.saveBtnHeader, { borderRadius: 14, height: 50, alignItems: 'center', justifyContent: 'center', opacity: editSaving ? 0.6 : 1 }]} onPress={saveEdit} disabled={editSaving}>
                  {editSaving ? <ActivityIndicator color="#fff" /> : <Text style={s.saveBtnHeaderText}>Save Changes</Text>}
                </TouchableOpacity>
              </View>
            </KeyboardAvoidingView>
          </View>
        </Modal>
      )}

      {/* Owner: Delete Confirm */}
      {isOwner && (
        <Modal visible={!!delBill} transparent animationType="fade" onRequestClose={() => setDelBill(null)}>
          <View style={[s.overlay, { justifyContent: 'center', padding: 24 }]}>
            <View style={{ backgroundColor: colors.bgCardHigh, borderRadius: 20, padding: 24 }}>
              <Text style={[s.modalTitle, { marginBottom: 8 }]}>🗑️ Delete Bill</Text>
              <Text style={{ color: colors.textMuted, marginBottom: 20 }}>Delete <Text style={{ color: colors.danger, fontWeight: '700' }}>{delBill?.bill_no}</Text>? This also deletes all payment history.</Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity style={[s.closeBtn, { flex: 1 }]} onPress={() => setDelBill(null)}><Text style={s.closeBtnText}>Cancel</Text></TouchableOpacity>
                <TouchableOpacity style={{ flex: 1, backgroundColor: colors.danger, borderRadius: 14, height: 48, alignItems: 'center', justifyContent: 'center', opacity: deleting ? 0.6 : 1 }} onPress={confirmDelete} disabled={deleting}>
                  {deleting ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '700' }}>Delete</Text>}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root:             { flex: 1, backgroundColor: colors.bg },
  center:           { flex: 1, alignItems: 'center', justifyContent: 'center' },

  // ✅ Fix 1: Proper spacing
  searchWrap:       { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 14, marginBottom: 8, backgroundColor: colors.bgInput, borderRadius: 14, paddingHorizontal: 14, height: 48, borderWidth: 1, borderColor: colors.border },
  searchIcon:       { fontSize: 16, marginRight: 8 },
  searchInput:      { flex: 1, color: colors.text, fontSize: 14 },
  filterScroll:     { height: 46, marginBottom: 10 },
  filterRow:        { paddingHorizontal: 16, paddingVertical: 6, gap: 8, flexDirection: 'row', alignItems: 'center' },
  filterChip:       { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border },
  filterChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  filterChipText:   { fontSize: 12, color: colors.textMuted, fontWeight: '600' },

  billCard:         { backgroundColor: colors.bgCard, borderRadius: 16, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
  billTop:          { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  billNo:           { fontSize: 15, fontWeight: '800', color: colors.accent, fontFamily: 'monospace' },
  badge:            { borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText:        { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  storeName:        { fontSize: 14, color: colors.text, fontWeight: '600', marginBottom: 2 },
  billDate:         { fontSize: 12, color: colors.textMuted, marginBottom: 12 },
  billAmts:         { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  amtLabel:         { fontSize: 10, color: colors.textDim, letterSpacing: 0.8, marginBottom: 2 },
  amtVal:           { fontSize: 18, fontWeight: '800', color: colors.text },
  histBtn:          { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingVertical: 8, alignItems: 'center' },
  histBtnText:      { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  fab:              { position: 'absolute', bottom: 24, right: 20, backgroundColor: colors.accent, borderRadius: 20, paddingHorizontal: 20, paddingVertical: 13, elevation: 6, shadowColor: colors.accent, shadowOpacity: 0.5, shadowRadius: 8 },
  fabText:          { color: '#fff', fontWeight: '700', fontSize: 14 },
  iconBtn:          { width: 30, height: 30, borderRadius: 8, backgroundColor: colors.bgInput, alignItems: 'center', justifyContent: 'center' },

  // History Modal
  overlay:          { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalCard:        { backgroundColor: colors.bgCardHigh, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '80%' },
  handle:           { width: 40, height: 4, backgroundColor: colors.border, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  modalTitle:       { fontSize: 20, fontWeight: '700', color: colors.text, marginBottom: 4 },
  modalSub:         { fontSize: 13, color: colors.textMuted, marginBottom: 16 },
  histRow:          { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  histName:         { fontSize: 14, color: colors.text, fontWeight: '600' },
  histDate:         { fontSize: 12, color: colors.textMuted },
  histAmt:          { fontSize: 15, fontWeight: '700', color: colors.success },
  emptyText:        { color: colors.textMuted, textAlign: 'center', marginTop: 20 },
  closeBtn:         { marginTop: 20, borderRadius: 14, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  closeBtnText:     { color: colors.textMuted, fontWeight: '600' },

  // ✅ Fix 2: Full-screen Add Bill
  fullModal:        { flex: 1, backgroundColor: colors.bg },
  fullModalHeader:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 52, paddingBottom: 16, backgroundColor: colors.bgCard, borderBottomWidth: 1, borderBottomColor: colors.border },
  backBtn:          { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.bgInput, alignItems: 'center', justifyContent: 'center' },
  backBtnText:      { color: colors.text, fontSize: 16 },
  fullModalTitle:   { fontSize: 17, fontWeight: '700', color: colors.text },
  saveBtnHeader:    { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 8 },
  saveBtnHeaderText:{ color: '#fff', fontWeight: '700', fontSize: 14 },

  label:            { fontSize: 10, fontWeight: '600', color: colors.textDim, letterSpacing: 1.2, marginBottom: 6 },
  formInput:        { backgroundColor: colors.bgInput, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, height: 50, color: colors.text, fontSize: 15 },

  selectedStoreBadge: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.accentSoft, borderRadius: 10, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: colors.accent },
  selectedStoreText:  { color: colors.accent, fontWeight: '700', fontSize: 14, flex: 1 },
  clearStore:         { color: colors.accent, fontSize: 16, paddingLeft: 8 },

  storeSearchWrap:    { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgInput, borderRadius: 12, paddingHorizontal: 12, height: 44, borderWidth: 1, borderColor: colors.border, marginBottom: 10 },
  storeSearchInput:   { flex: 1, color: colors.text, fontSize: 14 },

  storePick:          { padding: 14, borderRadius: 12, marginBottom: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgCard, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  storePickActive:    { backgroundColor: colors.accent, borderColor: colors.accent },
  storePickText:      { color: colors.text, fontSize: 14 },
  storePickRoute:     { color: colors.textDim, fontSize: 11 },

  modalBtns:          { flexDirection: 'row', gap: 12, marginTop: 8 },
  cancelBtn:          { flex: 1, borderRadius: 14, height: 50, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  cancelBtnText:      { color: colors.textMuted, fontWeight: '600' },
  saveBtn:            { flex: 2, backgroundColor: colors.accent, borderRadius: 14, height: 50, alignItems: 'center', justifyContent: 'center' },
  saveBtnText:        { color: '#fff', fontWeight: '700', fontSize: 15 },
});
