// src/screens/PreBillScreen.tsx
import React, { useState, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  ActivityIndicator, Alert, ScrollView,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy'; // ✅ Fix 3: use legacy API
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { colors } from '../theme/colors';

type PreBill = { id: string; bill_no: string; store_code: string; store_name: string; amount: number; bill_date: string; status: string; err_msg?: string; };

export default function PreBillScreen() {
  const [preBills,   setPreBills]   = useState<PreBill[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [extracting, setExtracting] = useState(false);
  const [selected,   setSelected]   = useState<Set<string>>(new Set());
  const [adding,     setAdding]     = useState(false);
  const [userId,     setUserId]     = useState('');
  const [storeMap,   setStoreMap]   = useState<Record<string, { id: string; name: string }>>({});

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) setUserId(user.id);

    const [pbRes, storesRes] = await Promise.all([
      supabase.from('pre_bills').select('*').order('created_at', { ascending: true }),
      supabase.from('stores').select('id,name,store_code').eq('is_active', true),
    ]);

    setPreBills(pbRes.data || []);
    const map: Record<string, { id: string; name: string }> = {};
    (storesRes.data || []).forEach((s: any) => { if (s.store_code) map[s.store_code.toLowerCase()] = { id: s.id, name: s.name }; });
    setStoreMap(map);
    setLoading(false);
  };

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, []));

  // ── PDF text extraction via regex (same logic as pdfplumber.py) ──
  const parseBillsFromText = (text: string): Array<{ bill_no: string; store_code: string; store_id: string | null; store_name: string; amount: number; bill_date: string; status: string }> => {
    const lines    = text.split('\n');
    const invBill: Record<string, string> = {};
    const amounts: number[] = [];
    let lastInv: string | null = null;
    let billDate = new Date().toISOString().split('T')[0];

    for (const line of lines) {
      const invM = line.match(/Invoice\s+No\.?\s*[:\s]+(\S+)/i);
      if (invM) lastInv = invM[1].trim();

      const retM = line.match(/Ret\.?\s*Code\.?\s*[:\s]+(\S+)/i);
      if (retM && lastInv && !(lastInv in invBill)) invBill[lastInv] = retM[1].trim();

      const amtM = line.match(/Net\s+Amount\s+Payable\s*:?\s*([\d,]+\.?\d*)/i);
      if (amtM) { const a = parseFloat(amtM[1].replace(/,/g, '')); if (!isNaN(a) && a > 0) amounts.push(a); }
    }

    const dM = text.match(/Invoice\s+Date\s*[:\s]+(\d{1,2}[.\-\/]\d{1,2}[.\-\/]\d{2,4})/i);
    if (dM) {
      const p = dM[1].split(/[.\-\/]/);
      if (p.length === 3) { const yr = p[2].length === 2 ? '20' + p[2] : p[2]; billDate = `${yr}-${p[1].padStart(2,'0')}-${p[0].padStart(2,'0')}`; }
    }

    const entries = Object.entries(invBill);
    const n = Math.min(entries.length, amounts.length);
    return entries.slice(0, n).map(([bill_no, store_code], i) => {
      const s = storeMap[store_code.toLowerCase()];
      return { bill_no, store_code, store_id: s?.id || null, store_name: s?.name || '— Not Found —', amount: amounts[i], bill_date: billDate, status: s ? 'matched' : 'notfound' };
    });
  };

  const pickAndExtract = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', multiple: true, copyToCacheDirectory: true });
      if (result.canceled || !result.assets?.length) return;

      setExtracting(true);
      const { data: existing } = await supabase.from('pre_bills').select('bill_no');
      const existingNos = new Set((existing || []).map((r: any) => r.bill_no));
      let totalNew = 0;

      for (const asset of result.assets) {
        // Read PDF as base64, extract text portions
        const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
        // Decode base64 to find readable text (PDFs embed text in ASCII streams)
        const decoded = atob(base64);
        // Extract text between stream markers
        const textChunks: string[] = [];
        const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
        let m;
        while ((m = streamRe.exec(decoded)) !== null) {
          const chunk = m[1].replace(/[^\x20-\x7E\n]/g, ' ');
          if (chunk.includes('Invoice') || chunk.includes('Ret.') || chunk.includes('Net Amount')) textChunks.push(chunk);
        }
        // Also scan full decoded text for keywords
        const fullText = decoded.replace(/[^\x20-\x7E\n]/g, ' ');
        textChunks.push(fullText);

        const combinedText = textChunks.join('\n');
        const bills = parseBillsFromText(combinedText);
        if (!bills.length) { Alert.alert('Warning', `No bills found in "${asset.name}"`); continue; }

        const newBills = bills.filter(b => !existingNos.has(b.bill_no));
        if (!newBills.length) { Alert.alert('Info', 'All bills already in pre-bill database'); continue; }

        const { error } = await supabase.from('pre_bills').insert(newBills.map(b => ({
          ...b, extracted_by: userId,
        })));
        if (error) { Alert.alert('DB Error', error.message); continue; }
        newBills.forEach(b => existingNos.add(b.bill_no));
        totalNew += newBills.length;
      }

      setExtracting(false);
      if (totalNew) { Alert.alert('✅ Success', `${totalNew} bill(s) extracted and saved`); load(); }
    } catch (e: any) { setExtracting(false); Alert.alert('Error', e.message); }
  };

  const toggleSelect = (id: string) => {
    setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  };

  const addToBills = async () => {
    const toAdd = preBills.filter(b => selected.has(b.id) && b.status === 'matched');
    if (!toAdd.length) return;
    setAdding(true);
    let ok = 0, fail = 0;
    for (const b of toAdd) {
      const { error } = await supabase.from('bills').insert({ bill_no: b.bill_no, bill_date: b.bill_date, store_id: (storeMap[b.store_code.toLowerCase()] || {}).id, total_amount: b.amount });
      if (error) { await supabase.from('pre_bills').update({ status:'error', err_msg: error.message.includes('unique') ? 'Duplicate' : 'Failed' }).eq('id', b.id); fail++; }
      else { await supabase.from('pre_bills').update({ status:'added' }).eq('id', b.id); ok++; }
    }
    setAdding(false); setSelected(new Set());
    if (ok)   Alert.alert('✅ Done', `${ok} bill(s) added to Bills`);
    if (fail) Alert.alert('⚠️ Some Failed', `${fail} bill(s) failed`);
    load();
  };

  const clearAll = () => {
    Alert.alert('Clear All', 'Delete ALL pre-bills from database?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await supabase.from('pre_bills').delete().in('status',['matched','notfound','added','error']);
        setSelected(new Set()); load();
      }},
    ]);
  };

  const matched  = preBills.filter(b => b.status === 'matched').length;
  const notFound = preBills.filter(b => b.status === 'notfound').length;
  const added    = preBills.filter(b => b.status === 'added').length;

  const renderBill = ({ item }: { item: PreBill }) => {
    const canSelect = item.status === 'matched';
    const isSelected = selected.has(item.id);
    const stColor = item.status === 'error' ? colors.danger : item.status === 'added' ? colors.textDim : item.status === 'matched' ? colors.success : colors.warning;
    const stLabel = item.status === 'error' ? `⚠ ${item.err_msg}` : item.status === 'added' ? '✓ Added' : item.status === 'matched' ? '✓ Matched' : '⚠ Not Found';
    return (
      <TouchableOpacity style={[s.billCard, item.status === 'added' && { opacity: 0.45 }, isSelected && s.billCardSelected]} onPress={() => canSelect && toggleSelect(item.id)} disabled={!canSelect} activeOpacity={0.7}>
        <View style={s.billCardLeft}>
          {canSelect && <View style={[s.checkbox, isSelected && s.checkboxActive]}>{isSelected && <Text style={s.checkmark}>✓</Text>}</View>}
        </View>
        <View style={s.billCardBody}>
          <Text style={s.billNo}>{item.bill_no}</Text>
          <Text style={s.storeCode}>{item.store_code}</Text>
          <Text style={s.storeName}>{item.store_name}</Text>
          <Text style={s.billAmt}>₹{Number(item.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Text>
          <Text style={s.billDate}>{item.bill_date}</Text>
        </View>
        <Text style={[s.status, { color: stColor }]}>{stLabel}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={s.root}>
      {/* Upload Button */}
      <TouchableOpacity style={s.uploadBtn} onPress={pickAndExtract} disabled={extracting}>
        {extracting
          ? <><ActivityIndicator color="#fff" style={{ marginRight: 8 }} /><Text style={s.uploadBtnText}>Extracting…</Text></>
          : <><Text style={s.uploadIcon}>📄</Text><Text style={s.uploadBtnText}>Upload PDF Bills</Text></>}
      </TouchableOpacity>

      {/* Summary chips */}
      {preBills.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.summaryRow}>
          <SumChip label="Total" value={preBills.length} color={colors.accent} />
          <SumChip label="Matched" value={matched} color={colors.success} />
          <SumChip label="Not Found" value={notFound} color={colors.warning} />
          <SumChip label="Added" value={added} color={colors.textDim} />
          <TouchableOpacity style={s.clearChip} onPress={clearAll}><Text style={s.clearChipText}>🗑 Clear All</Text></TouchableOpacity>
        </ScrollView>
      )}

      {loading
        ? <View style={s.center}><ActivityIndicator color={colors.accent} /></View>
        : preBills.length === 0
          ? <View style={s.empty}><Text style={s.emptyIcon}>📤</Text><Text style={s.emptyTitle}>No Pre-Bills</Text><Text style={s.emptyText}>Upload a PDF to extract bill details</Text></View>
          : <FlatList data={preBills} keyExtractor={i => i.id} renderItem={renderBill} contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 100 }} />}

      {/* Add to Bills Bar */}
      {selected.size > 0 && (
        <View style={s.bottomBar}>
          <Text style={s.selCount}>{selected.size} selected</Text>
          <TouchableOpacity style={[s.addBtn, adding && { opacity: 0.6 }]} onPress={addToBills} disabled={adding}>
            {adding ? <ActivityIndicator color="#fff" /> : <Text style={s.addBtnText}>✅ Add to Bills</Text>}
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

function SumChip({ label, value, color }: any) {
  return (
    <View style={s.sumChip}>
      <Text style={[s.sumVal, { color }]}>{value}</Text>
      <Text style={s.sumLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root:            { flex: 1, backgroundColor: colors.bg },
  center:          { flex: 1, alignItems: 'center', justifyContent: 'center' },
  uploadBtn:       { margin: 16, backgroundColor: colors.accent, borderRadius: 16, height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  uploadIcon:      { fontSize: 22 },
  uploadBtnText:   { color: '#fff', fontWeight: '700', fontSize: 16 },
  summaryRow:      { paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  sumChip:         { backgroundColor: colors.bgCard, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  sumVal:          { fontSize: 18, fontWeight: '800' },
  sumLabel:        { fontSize: 10, color: colors.textMuted },
  clearChip:       { backgroundColor: colors.dangerSoft, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: colors.danger + '44', justifyContent: 'center' },
  clearChipText:   { color: colors.danger, fontWeight: '600', fontSize: 12 },
  empty:           { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
  emptyIcon:       { fontSize: 48, marginBottom: 16 },
  emptyTitle:      { fontSize: 18, fontWeight: '700', color: colors.text, marginBottom: 8 },
  emptyText:       { fontSize: 14, color: colors.textMuted, textAlign: 'center' },
  billCard:        { backgroundColor: colors.bgCard, borderRadius: 14, padding: 14, marginBottom: 8, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  billCardSelected:{ borderColor: colors.accent, backgroundColor: colors.accentSoft },
  billCardLeft:    { marginRight: 12 },
  checkbox:        { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  checkboxActive:  { backgroundColor: colors.accent, borderColor: colors.accent },
  checkmark:       { color: '#fff', fontSize: 13, fontWeight: '700' },
  billCardBody:    { flex: 1 },
  billNo:          { fontSize: 14, fontWeight: '800', color: colors.accent, fontFamily: 'monospace' },
  storeCode:       { fontSize: 11, color: colors.textDim, fontFamily: 'monospace' },
  storeName:       { fontSize: 13, color: colors.text, fontWeight: '600' },
  billAmt:         { fontSize: 14, fontWeight: '700', color: colors.text },
  billDate:        { fontSize: 11, color: colors.textMuted },
  status:          { fontSize: 11, fontWeight: '700', textAlign: 'right', maxWidth: 80 },
  bottomBar:       { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: colors.bgCardHigh, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, paddingBottom: 32 },
  selCount:        { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  addBtn:          { backgroundColor: colors.accent, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12 },
  addBtnText:      { color: '#fff', fontWeight: '700', fontSize: 14 },
});
