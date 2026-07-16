// src/screens/BillsScreen.tsx
import React, { useState, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  TextInput, ScrollView, Modal, ActivityIndicator, Alert,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { colors } from '../theme/colors';

type Bill = { id: string; bill_no: string; bill_date: string; total_amount: number; paid_amount: number; balance: number; status: string; stores: { name: string } | null; };

export default function BillsScreen() {
  const [bills,        setBills]        = useState<Bill[]>([]);
  const [filtered,     setFiltered]     = useState<Bill[]>([]);
  const [search,       setSearch]       = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading,      setLoading]      = useState(true);
  const [historyBill,  setHistoryBill]  = useState<Bill | null>(null);
  const [history,      setHistory]      = useState<any[]>([]);
  const [histLoading,  setHistLoading]  = useState(false);
  const [addModal,     setAddModal]     = useState(false);
  const [stores,       setStores]       = useState<any[]>([]);
  const [form,         setForm]         = useState({ bill_no:'', bill_date: new Date().toISOString().split('T')[0], store_id:'', total_amount:'' });
  const [saving,       setSaving]       = useState(false);

  const load = async () => {
    const [billsRes, storesRes] = await Promise.all([
      supabase.from('bills').select('*,stores(name)').order('bill_date',{ascending:false}),
      supabase.from('stores').select('id,name').eq('is_active',true).order('name'),
    ]);
    setBills(billsRes.data || []);
    setFiltered(billsRes.data || []);
    setStores(storesRes.data || []);
    setLoading(false);
  };

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, []));

  const applyFilter = (list: Bill[], q: string, st: string) => {
    let r = list;
    if (st !== 'All') r = r.filter(b => b.status === st.toLowerCase());
    if (q) r = r.filter(b => b.bill_no.toLowerCase().includes(q.toLowerCase()) || (b.stores?.name || '').toLowerCase().includes(q.toLowerCase()));
    setFiltered(r);
  };
  const onSearch = (q: string) => { setSearch(q); applyFilter(bills, q, statusFilter); };
  const onStatus = (st: string) => { setStatusFilter(st); applyFilter(bills, search, st); };

  const openHistory = async (bill: Bill) => {
    setHistoryBill(bill); setHistLoading(true);
    const { data } = await supabase.from('collections').select('amount_collected,collected_at,profiles(name)').eq('bill_id', bill.id).order('collected_at',{ascending:false});
    setHistory(data || []);
    setHistLoading(false);
  };

  const saveBill = async () => {
    if (!form.bill_no || !form.store_id || !form.total_amount) { Alert.alert('Error','Fill all required fields'); return; }
    setSaving(true);
    const { error } = await supabase.from('bills').insert({ bill_no: form.bill_no, bill_date: form.bill_date, store_id: form.store_id, total_amount: parseFloat(form.total_amount) });
    if (error) { Alert.alert('Error', error.message.includes('unique') ? 'Bill number already exists' : error.message); setSaving(false); return; }
    setAddModal(false); setForm({ bill_no:'', bill_date: new Date().toISOString().split('T')[0], store_id:'', total_amount:'' });
    setSaving(false); load();
  };

  const statusColor = (s: string) => s === 'paid' ? colors.success : s === 'partial' ? colors.warning : colors.danger;
  const fmtINR = (n: number) => '₹' + (n || 0).toLocaleString('en-IN');
  const fmtDate = (d: string) => new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' });

  const renderBill = ({ item }: { item: Bill }) => (
    <View style={s.billCard}>
      <View style={s.billTop}>
        <Text style={s.billNo}>{item.bill_no}</Text>
        <View style={[s.badge, { backgroundColor: statusColor(item.status) + '22' }]}>
          <Text style={[s.badgeText, { color: statusColor(item.status) }]}>{item.status?.toUpperCase()}</Text>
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

  return (
    <View style={s.root}>
      {/* Search */}
      <View style={s.searchWrap}>
        <Text style={s.searchIcon}>🔍</Text>
        <TextInput style={s.searchInput} placeholder="Search bill no or store..." placeholderTextColor={colors.textDim} value={search} onChangeText={onSearch} />
      </View>

      {/* Status filters */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 44 }} contentContainerStyle={s.filterRow}>
        {['All','Pending','Partial','Paid'].map(st => (
          <TouchableOpacity key={st} style={[s.filterChip, statusFilter === st && s.filterChipActive]} onPress={() => onStatus(st)}>
            <Text style={[s.filterChipText, statusFilter === st && { color: '#fff' }]}>{st}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {loading
        ? <View style={s.center}><ActivityIndicator color={colors.accent} /></View>
        : <FlatList data={filtered} keyExtractor={i => i.id} renderItem={renderBill} contentContainerStyle={{ padding: 16, paddingTop: 8, paddingBottom: 80 }} />}

      {/* Add Bill FAB */}
      <TouchableOpacity style={s.fab} onPress={() => setAddModal(true)}>
        <Text style={s.fabText}>+ Add Bill</Text>
      </TouchableOpacity>

      {/* History Modal */}
      <Modal visible={!!historyBill} transparent animationType="slide" onRequestClose={() => setHistoryBill(null)}>
        <View style={s.overlay}>
          <View style={s.modalCard}>
            <View style={s.handle} />
            <Text style={s.modalTitle}>Payment History</Text>
            <Text style={s.modalSub}>{historyBill?.bill_no} · {historyBill?.stores?.name}</Text>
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
            <TouchableOpacity style={s.closeBtn} onPress={() => setHistoryBill(null)}>
              <Text style={s.closeBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Add Bill Modal */}
      <Modal visible={addModal} transparent animationType="slide" onRequestClose={() => setAddModal(false)}>
        <View style={s.overlay}>
          <View style={s.modalCard}>
            <View style={s.handle} />
            <Text style={s.modalTitle}>Add New Bill</Text>
            {[
              { label: 'INVOICE NO *', key: 'bill_no', placeholder: 'e.g. W08A500804' },
              { label: 'BILL DATE',    key: 'bill_date', placeholder: 'YYYY-MM-DD' },
              { label: 'TOTAL AMOUNT *', key: 'total_amount', placeholder: '0.00', keyboardType: 'decimal-pad' },
            ].map(f => (
              <View key={f.key} style={{ marginBottom: 14 }}>
                <Text style={s.label}>{f.label}</Text>
                <TextInput style={s.formInput} placeholder={f.placeholder} placeholderTextColor={colors.textDim}
                  value={(form as any)[f.key]} onChangeText={v => setForm(p => ({ ...p, [f.key]: v }))}
                  keyboardType={(f as any).keyboardType || 'default'} />
              </View>
            ))}
            <Text style={s.label}>STORE *</Text>
            <ScrollView style={{ maxHeight: 120, marginBottom: 16 }}>
              {stores.map(st => (
                <TouchableOpacity key={st.id} style={[s.storePick, form.store_id === st.id && s.storePickActive]} onPress={() => setForm(p => ({ ...p, store_id: st.id }))}>
                  <Text style={[s.storePickText, form.store_id === st.id && { color: '#fff' }]}>{st.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={s.modalBtns}>
              <TouchableOpacity style={s.cancelBtn} onPress={() => setAddModal(false)}>
                <Text style={s.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.saveBtn, saving && { opacity: 0.6 }]} onPress={saveBill} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.saveBtnText}>Save Bill</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  root:           { flex: 1, backgroundColor: colors.bg },
  center:         { flex: 1, alignItems: 'center', justifyContent: 'center' },
  searchWrap:     { flexDirection: 'row', alignItems: 'center', margin: 16, marginBottom: 8, backgroundColor: colors.bgInput, borderRadius: 14, paddingHorizontal: 14, height: 48, borderWidth: 1, borderColor: colors.border },
  searchIcon:     { fontSize: 16, marginRight: 8 },
  searchInput:    { flex: 1, color: colors.text, fontSize: 14 },
  filterRow:      { paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  filterChip:     { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border },
  filterChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  filterChipText: { fontSize: 12, color: colors.textMuted, fontWeight: '600' },
  billCard:       { backgroundColor: colors.bgCard, borderRadius: 16, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
  billTop:        { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  billNo:         { fontSize: 15, fontWeight: '800', color: colors.accent, fontFamily: 'monospace' },
  badge:          { borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText:      { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  storeName:      { fontSize: 14, color: colors.text, fontWeight: '600', marginBottom: 2 },
  billDate:       { fontSize: 12, color: colors.textMuted, marginBottom: 12 },
  billAmts:       { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  amtLabel:       { fontSize: 9, color: colors.textDim, letterSpacing: 0.8, marginBottom: 2 },
  amtVal:         { fontSize: 14, fontWeight: '700', color: colors.text },
  histBtn:        { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingVertical: 8, alignItems: 'center' },
  histBtnText:    { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  fab:            { position: 'absolute', bottom: 24, right: 20, backgroundColor: colors.accent, borderRadius: 20, paddingHorizontal: 20, paddingVertical: 13, elevation: 6, shadowColor: colors.accent, shadowOpacity: 0.5, shadowRadius: 8 },
  fabText:        { color: '#fff', fontWeight: '700', fontSize: 14 },
  overlay:        { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalCard:      { backgroundColor: colors.bgCardHigh, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, maxHeight: '85%' },
  handle:         { width: 40, height: 4, backgroundColor: colors.border, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  modalTitle:     { fontSize: 20, fontWeight: '700', color: colors.text, marginBottom: 4 },
  modalSub:       { fontSize: 13, color: colors.textMuted, marginBottom: 16 },
  histRow:        { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  histName:       { fontSize: 14, color: colors.text, fontWeight: '600' },
  histDate:       { fontSize: 12, color: colors.textMuted },
  histAmt:        { fontSize: 15, fontWeight: '700', color: colors.success },
  emptyText:      { color: colors.textMuted, textAlign: 'center', marginTop: 20 },
  closeBtn:       { marginTop: 20, borderRadius: 14, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  closeBtnText:   { color: colors.textMuted, fontWeight: '600' },
  label:          { fontSize: 10, fontWeight: '600', color: colors.textDim, letterSpacing: 1.2, marginBottom: 6 },
  formInput:      { backgroundColor: colors.bgInput, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, height: 48, color: colors.text, fontSize: 15 },
  storePick:      { padding: 10, borderRadius: 8, marginBottom: 4, borderWidth: 1, borderColor: colors.border },
  storePickActive:{ backgroundColor: colors.accent, borderColor: colors.accent },
  storePickText:  { color: colors.textMuted, fontSize: 13 },
  modalBtns:      { flexDirection: 'row', gap: 12, marginTop: 8 },
  cancelBtn:      { flex: 1, borderRadius: 14, height: 50, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  cancelBtnText:  { color: colors.textMuted, fontWeight: '600' },
  saveBtn:        { flex: 2, backgroundColor: colors.accent, borderRadius: 14, height: 50, alignItems: 'center', justifyContent: 'center' },
  saveBtnText:    { color: '#fff', fontWeight: '700', fontSize: 15 },
});
