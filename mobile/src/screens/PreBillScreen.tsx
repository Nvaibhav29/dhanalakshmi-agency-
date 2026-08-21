// src/screens/PreBillScreen.tsx
import React, { useState, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  ActivityIndicator, Alert, ScrollView, Modal, TextInput, KeyboardAvoidingView, Platform,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useFocusEffect } from '@react-navigation/native';
import { decompressSync } from 'fflate';
import { supabase } from '../lib/supabase';
import { colors } from '../theme/colors';

type PreBill = { id: string; bill_no: string; store_code: string; store_name: string; amount: number; bill_date: string; status: string; err_msg?: string; is_dummy?: boolean; };

// ─────────────────────────────────────────────
//  PDF Text Extraction (zlib-aware)
// ─────────────────────────────────────────────
function findSeq(data: Uint8Array, seq: string, start: number): number {
  const seqBytes = Array.from(seq).map(c => c.charCodeAt(0));
  outer: for (let i = start; i <= data.length - seqBytes.length; i++) {
    for (let j = 0; j < seqBytes.length; j++) {
      if (data[i + j] !== seqBytes[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function decodePDFString(s: string): string {
  return s
    .replace(/\\(\d{3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)))
    .replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t')
    .replace(/\\\\/g, '\\').replace(/\\(.)/g, '$1');
}

// React Native TextDecoder only supports utf-8, NOT latin1.
// This helper maps each byte directly to a char — same as latin1 decoding.
function bytesToStr(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}

function extractTextFromPDFBytes(bytes: Uint8Array): string {
  const parts: string[] = [];
  let pos = 0;

  while (pos < bytes.length) {
    const si = findSeq(bytes, 'stream', pos);
    if (si === -1) break;

    let ds = si + 6;
    if (bytes[ds] === 13) ds++;
    if (bytes[ds] === 10) ds++;

    const ei = findSeq(bytes, 'endstream', ds);
    if (ei === -1) break;

    let de = ei;
    while (de > ds && (bytes[de - 1] === 13 || bytes[de - 1] === 10)) de--;

    if (de > ds) {
      const chunk = bytes.slice(ds, de);
      let text = '';
      try {
        // Most PDFs: FlateDecode (zlib)
        const dec = decompressSync(chunk);
        text = bytesToStr(dec);
      } catch {
        // Uncompressed stream — read as-is
        text = bytesToStr(chunk);
      }
      parts.push(text);
    }
    pos = ei + 9;
  }

  // Extract strings from PDF content operators
  const all = parts.join('\n');
  const result: string[] = [];

  // Tj operator: (text) Tj
  const tjRe = /\(([^)\\]*(?:\\.[^)\\]*)*)\)\s*(?:Tj|'|")/g;
  let m;
  while ((m = tjRe.exec(all)) !== null) result.push(decodePDFString(m[1]));

  // TJ operator: [(text1)(text2)] TJ
  const TJRe = /\[([^\]]+)\]\s*TJ/g;
  while ((m = TJRe.exec(all)) !== null) {
    const inner = m[1];
    const pp = inner.match(/\(([^)]*)\)/g) || [];
    pp.forEach(p => result.push(decodePDFString(p.slice(1, -1))));
  }

  // Fallback: all parenthesised strings (catches some PDFs)
  if (result.length === 0) {
    const fallRe = /\(([^)]{2,})\)/g;
    while ((m = fallRe.exec(all)) !== null) {
      const t = decodePDFString(m[1]);
      if (/[A-Za-z0-9]/.test(t)) result.push(t);
    }
  }

  // Also include raw decompressed text that already has our keywords
  const combined = result.join(' ') + '\n' + all;
  return combined;
}

// ─────────────────────────────────────────────
//  Bill Pattern Extraction
//  Exact port of Python pdfplumber logic —
//  tested: finds all 31 bills from actual PDF
// ─────────────────────────────────────────────
function parseBillsFromText(
  text: string,
  storeMap: Record<string, { id: string; name: string }>
): Array<{ bill_no: string; store_code: string; store_id: string | null; store_name: string; amount: number; bill_date: string; status: string }> {

  // Our PDF puts VALUE before LABEL in stream order:
  //   "W08A500804 Invoice No. :"  and  "C001584990 Ret. Code :"
  const invMatches = [...text.matchAll(/([A-Z][A-Z0-9]{4,})\s+Invoice\s+No\.?\s*:/gi)];
  const retMatches = [...text.matchAll(/([A-Z][A-Z0-9]{4,})\s+Ret\.?\s*Code/gi)];
  const amtMatches = [...text.matchAll(/Net\s+Amount\s+Payable\s*:?\s*([\d,]+\.?\d*)/gi)];

  // Date
  const dateM = text.match(/(\d{1,2}[.\/\-]\d{1,2}[.\/\-]\d{2,4})\s+Invoice\s+Date/i)
             || text.match(/Invoice\s+Date\s*:\s*(\d{1,2}[.\/\-]\d{1,2}[.\/\-]\d{2,4})/i);

  // Python equivalent: inv_bill = {}  (dict keyed by invoice no → ret code)
  // Positional pairing: for each invoice, find the NEXT unused ret code after it
  // 2-page bill dedup: if invoice already in dict, skip it
  const inv_bill: Record<string, string> = {};
  const usedRetPos = new Set<number>();

  for (const inv of invMatches) {
    const invNo = inv[1].trim();
    if (invNo in inv_bill) continue; // duplicate (2-page bill)
    const nextRet = retMatches.find(r => (r.index ?? 0) > (inv.index ?? 0) && !usedRetPos.has(r.index ?? 0));
    if (nextRet) {
      inv_bill[invNo] = nextRet[1].trim();
      usedRetPos.add(nextRet.index ?? 0);
    }
  }

  // Python equivalent: bill_am — collect ALL Net Amount Payable values
  const bill_am = amtMatches
    .map(m => parseFloat(m[1].replace(/,/g, '')))
    .filter(a => !isNaN(a) && a > 0);

  let billDate = new Date().toISOString().split('T')[0];
  if (dateM) {
    const p = dateM[1].split(/[.\/\-]/);
    if (p.length === 3) {
      const yr = p[2].length === 2 ? '20' + p[2] : p[2];
      billDate = `${yr}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}`;
    }
  }

  const entries = Object.entries(inv_bill);
  const n = Math.min(entries.length, bill_am.length);
  if (n === 0) return [];

  return entries.slice(0, n).map(([bill_no, store_code], i) => {
    const s = storeMap[store_code.toLowerCase()];
    return {
      bill_no, store_code,
      store_id:   s?.id   || null,
      store_name: s?.name || '— Not Found —',
      amount:     bill_am[i],
      bill_date:  billDate,
      status:     s ? 'matched' : 'notfound',
    };
  });
}


// ─────────────────────────────────────────────
//  Screen Component
// ─────────────────────────────────────────────
export default function PreBillScreen({ isOwner = false }: { isOwner?: boolean }) {
  const [preBills,   setPreBills]   = useState<PreBill[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [extracting, setExtracting] = useState(false);
  const [selected,   setSelected]   = useState<Set<string>>(new Set());
  const [adding,     setAdding]     = useState(false);
  const [userId,     setUserId]     = useState('');
  const [storeMap,   setStoreMap]   = useState<Record<string, { id: string; name: string }>>({});
  const [activeTab,  setActiveTab]  = useState<'all' | 'dummy'>('all');
  const [search,     setSearch]     = useState('');

  // Manual entry modal
  const [manualModal, setManualModal] = useState(false);
  const [mForm, setMForm] = useState({ bill_no: '', store_code: '', amount: '', bill_date: new Date().toISOString().split('T')[0] });
  const [mSaving, setMSaving] = useState(false);
  // Owner: edit + delete
  const [editItem,   setEditItem]   = useState<PreBill | null>(null);
  const [editForm,   setEditForm]   = useState({ bill_no: '', amount: '', bill_date: '' });
  const [editSaving, setEditSaving] = useState(false);
  const [delItem,    setDelItem]    = useState<PreBill | null>(null);
  const [deleting,   setDeleting]   = useState(false);

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) setUserId(user.id);

    const [pbRes, storesRes] = await Promise.all([
      supabase.from('pre_bills').select('*').order('created_at', { ascending: true }),
      supabase.from('stores').select('id,name,store_code').eq('is_active', true),
    ]);

    setPreBills(pbRes.data || []);
    const map: Record<string, { id: string; name: string }> = {};
    (storesRes.data || []).forEach((s: any) => {
      if (s.store_code) map[s.store_code.toLowerCase()] = { id: s.id, name: s.name };
    });
    setStoreMap(map);
    setLoading(false);
  };

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, []));

  const pickAndExtract = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', multiple: true, copyToCacheDirectory: true });
      if (result.canceled || !result.assets?.length) return;

      setExtracting(true);
      const { data: existing } = await supabase.from('pre_bills').select('bill_no');
      const existingNos = new Set((existing || []).map((r: any) => r.bill_no));
      let totalNew = 0;

      for (const asset of result.assets) {
        try {
          // ✅ Fix: Read PDF bytes, decompress streams with fflate, extract text
          const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });

          // Convert base64 → Uint8Array
          const binaryStr = atob(base64);
          const bytes = new Uint8Array(binaryStr.length);
          for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);

          // Extract text from decompressed PDF streams
          const text = extractTextFromPDFBytes(bytes);
          const bills = parseBillsFromText(text, storeMap);

          if (!bills.length) {
            // Show debug info to help diagnose
            const snippet = text.slice(0, 300).replace(/[^\x20-\x7E\n]/g, '?');
            Alert.alert(
              'No Bills Found',
              `Could not detect bills in "${asset.name}".\n\nExtracted text preview:\n"${snippet}"\n\nTip: Use "Manual Entry" to add bills manually.`,
              [{ text: 'OK' }, { text: 'Manual Entry', onPress: () => setManualModal(true) }]
            );
            continue;
          }

          const newBills = bills.filter(b => !existingNos.has(b.bill_no));
          if (!newBills.length) { Alert.alert('Info', 'All bills already in database'); continue; }

          const { error } = await supabase.from('pre_bills').insert(newBills.map(b => ({ ...b, extracted_by: userId })));
          if (error) { Alert.alert('DB Error', error.message); continue; }
          newBills.forEach(b => existingNos.add(b.bill_no));
          totalNew += newBills.length;
        } catch (e: any) {
          Alert.alert('Error reading PDF', e?.message || 'Unknown error');
        }
      }

      setExtracting(false);
      if (totalNew) { Alert.alert('✅ Success', `${totalNew} bill(s) extracted and saved`); load(); }
    } catch (e: any) {
      setExtracting(false);
      Alert.alert('Error', e.message);
    }
  };

  const saveManual = async () => {
    if (!mForm.bill_no || !mForm.store_code || !mForm.amount) {
      Alert.alert('Error', 'Fill in Bill No, Store Code and Amount');
      return;
    }
    setMSaving(true);
    const s = storeMap[mForm.store_code.toLowerCase()];
    const { error } = await supabase.from('pre_bills').insert({
      bill_no:    mForm.bill_no.toUpperCase().trim(),
      store_code: mForm.store_code.toUpperCase().trim(),
      store_id:   s?.id   || null,
      store_name: s?.name || '— Not Found —',
      amount:     parseFloat(mForm.amount),
      bill_date:  mForm.bill_date,
      status:     s ? 'matched' : 'notfound',
      extracted_by: userId,
    });
    setMSaving(false);
    if (error) { Alert.alert('Error', error.message); return; }
    setManualModal(false);
    setMForm({ bill_no: '', store_code: '', amount: '', bill_date: new Date().toISOString().split('T')[0] });
    load();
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
      const st = storeMap[b.store_code.toLowerCase()];
      const { error } = await supabase.from('bills').insert({ bill_no: b.bill_no, bill_date: b.bill_date, store_id: st?.id, total_amount: b.amount });
      if (error) {
        // Keep in list with error status if failed
        await supabase.from('pre_bills').update({ status: 'error', err_msg: error.message.includes('unique') ? 'Duplicate' : 'Failed' }).eq('id', b.id);
        fail++;
      } else {
        // Delete from pre_bills so it disappears from D Bills completely
        await supabase.from('pre_bills').delete().eq('id', b.id);
        ok++;
      }
    }
    setAdding(false); setSelected(new Set());
    if (ok)   Alert.alert('✅ Done', `${ok} bill(s) added to Bills`);
    if (fail) Alert.alert('⚠️ Some Failed', `${fail} bill(s) failed (still in D Bills)`);
    load();
  };

  const clearAll = () => {
    Alert.alert('Clear All', 'Delete ALL pre-bills from database?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await supabase.from('pre_bills').delete().in('status', ['matched', 'notfound', 'added', 'error']);
        setSelected(new Set()); load();
      }},
    ]);
  };

  const deleteSelected = () => {
    Alert.alert('Delete', `Delete ${selected.size} selected bill(s)?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => {
        await supabase.from('pre_bills').delete().in('id', [...selected]);
        setSelected(new Set()); load();
      }},
    ]);
  };

  const addToDummy = async () => {
    const { error } = await supabase.from('pre_bills').update({ is_dummy: true }).in('id', [...selected]);
    if (error) {
      Alert.alert('Error', 'Run this SQL in Supabase first:\n\nALTER TABLE pre_bills ADD COLUMN IF NOT EXISTS is_dummy BOOLEAN DEFAULT FALSE;');
      return;
    }
    setSelected(new Set()); load();
  };

  const removeFromDummy = async () => {
    const { error } = await supabase.from('pre_bills').update({ is_dummy: false }).in('id', [...selected]);
    if (error) { Alert.alert('Error', error.message); return; }
    setSelected(new Set()); load();
  };

  // Owner: edit D Bill
  const saveEdit = async () => {
    if (!editItem) return;
    setEditSaving(true);
    const { error } = await supabase.from('pre_bills').update({
      bill_no:    editForm.bill_no.trim().toUpperCase(),
      amount:     parseFloat(editForm.amount),
      bill_date:  editForm.bill_date,
    }).eq('id', editItem.id);
    setEditSaving(false);
    if (error) { Alert.alert('Error', error.message); return; }
    setEditItem(null); load();
  };

  // Owner: delete D Bill
  const confirmDelItem = async () => {
    if (!delItem) return;
    setDeleting(true);
    const { error } = await supabase.from('pre_bills').delete().eq('id', delItem.id);
    setDeleting(false);
    if (error) { Alert.alert('Error', error.message); return; }
    setDelItem(null); load();
  };

  const selectAll = () => {
    const visibleBills = activeTab === 'dummy'
      ? preBills.filter(b => b.is_dummy)
      : preBills.filter(b => !b.is_dummy && b.status === 'matched');
    const ids = visibleBills.map(b => b.id);
    if (selected.size === ids.length && ids.length > 0) {
      setSelected(new Set());
    } else {
      setSelected(new Set(ids));
    }
  };

  const matched  = preBills.filter(b => !b.is_dummy && b.status === 'matched').length;
  const notFound = preBills.filter(b => !b.is_dummy && b.status === 'notfound').length;
  const added    = preBills.filter(b => !b.is_dummy && b.status === 'added').length;
  const dummyCount = preBills.filter(b => b.is_dummy).length;

  const visibleBills = (activeTab === 'dummy'
    ? preBills.filter(b => b.is_dummy)
    : preBills.filter(b => !b.is_dummy)
  ).filter(b => {
    if (!search.trim()) return true;
    const lq = search.toLowerCase();
    return b.bill_no.toLowerCase().includes(lq) || (b.store_name || '').toLowerCase().includes(lq) || (b.store_code || '').toLowerCase().includes(lq);
  });

  const allVisibleSelected = visibleBills.length > 0 && visibleBills.every(b => selected.has(b.id));

  const renderBill = ({ item }: { item: PreBill }) => {
    const canSelect = activeTab === 'dummy' ? true : item.status === 'matched';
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
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Text style={[s.status, { color: stColor }]}>{stLabel}</Text>
          {isOwner && (
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
              <TouchableOpacity onPress={() => { setEditItem(item); setEditForm({ bill_no: item.bill_no, amount: String(item.amount), bill_date: item.bill_date }); }} style={{ padding: 4 }}>
                <Text style={{ color: colors.accent, fontSize: 14 }}>✏️</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setDelItem(item)} style={{ padding: 4 }}>
                <Text style={{ color: colors.danger, fontSize: 14 }}>🗑️</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={s.root}>
      {/* Buttons Row */}
      <View style={s.btnRow}>
        <TouchableOpacity style={[s.uploadBtn, { flex: 2 }]} onPress={pickAndExtract} disabled={extracting}>
          {extracting
            ? <><ActivityIndicator color="#fff" style={{ marginRight: 8 }} /><Text style={s.uploadBtnText}>Extracting…</Text></>
            : <><Text style={s.uploadIcon}>📄</Text><Text style={s.uploadBtnText}>Upload PDF</Text></>}
        </TouchableOpacity>
        <TouchableOpacity style={[s.manualBtn]} onPress={() => setManualModal(true)}>
          <Text style={s.manualBtnText}>✏️ Manual</Text>
        </TouchableOpacity>
      </View>

      {/* Tab switcher */}
      <View style={s.tabRow}>
        <TouchableOpacity style={[s.tabBtn, activeTab === 'all' && s.tabBtnActive]} onPress={() => { setActiveTab('all'); setSelected(new Set()); }}>
          <Text style={[s.tabBtnText, activeTab === 'all' && s.tabBtnActiveText]}>All ({preBills.filter(b => !b.is_dummy).length})</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[s.tabBtn, activeTab === 'dummy' && s.tabBtnActive]} onPress={() => { setActiveTab('dummy'); setSelected(new Set()); }}>
          <Text style={[s.tabBtnText, activeTab === 'dummy' && s.tabBtnActiveText]}>🗂 Dummy Bills ({dummyCount})</Text>
        </TouchableOpacity>
      </View>

      {/* Search */}
      <View style={s.searchWrap}>
        <Text style={{ fontSize: 14, marginRight: 8 }}>🔍</Text>
        <TextInput
          style={{ flex: 1, color: colors.text, fontSize: 14 }}
          placeholder="Search bill no or store..."
          placeholderTextColor={colors.textDim}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {/* Summary chips */}
      {preBills.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.summaryRow}>
          {activeTab === 'all' && <>
            <SumChip label="Matched"   value={matched}   color={colors.success} />
            <SumChip label="Not Found" value={notFound}  color={colors.warning} />
            <SumChip label="Added"     value={added}     color={colors.textDim} />
          </>}
          {visibleBills.length > 0 && (
            <TouchableOpacity style={[s.selectAllChip, allVisibleSelected && s.selectAllChipActive]} onPress={selectAll}>
              <Text style={[s.clearChipText, allVisibleSelected && { color: '#fff' }]}>
                {allVisibleSelected ? '✓ Deselect All' : '☑ Select All'}
              </Text>
            </TouchableOpacity>
            )}
        </ScrollView>
      )}


      {loading
        ? <View style={s.center}><ActivityIndicator color={colors.accent} /></View>
        : visibleBills.length === 0
          ? <View style={s.empty}>
              <Text style={s.emptyIcon}>{activeTab === 'dummy' ? '🗂' : '📤'}</Text>
              <Text style={s.emptyTitle}>{activeTab === 'dummy' ? 'No Dummy Bills' : 'No Pre-Bills'}</Text>
              <Text style={s.emptyText}>{activeTab === 'dummy' ? 'Move bills here using "Add to Dummy"' : 'Upload a PDF or use Manual Entry'}</Text>
            </View>
          : <FlatList data={visibleBills} keyExtractor={i => i.id} renderItem={renderBill} contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 100 }} />}

      {/* Action Bar */}
      {selected.size > 0 && (
        <View style={s.bottomBar}>
          <Text style={s.selCount}>{selected.size} selected</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {activeTab === 'all' && (
              <TouchableOpacity style={[s.addBtn, adding && { opacity: 0.6 }]} onPress={addToBills} disabled={adding}>
                {adding ? <ActivityIndicator color="#fff" /> : <Text style={s.addBtnText}>✅ Add</Text>}
              </TouchableOpacity>
            )}
            {activeTab === 'all' && (
              <TouchableOpacity style={s.dummyBtn} onPress={addToDummy}>
                <Text style={s.dummyBtnText}>🗂 Dummy</Text>
              </TouchableOpacity>
            )}
            {activeTab === 'dummy' && (
              <TouchableOpacity style={s.dummyBtn} onPress={removeFromDummy}>
                <Text style={s.dummyBtnText}>Add to All</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* Manual Entry Modal */}
      <Modal visible={manualModal} animationType="slide" onRequestClose={() => setManualModal(false)}>
        <KeyboardAvoidingView style={s.fullModal} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={s.fullModalHeader}>
            <TouchableOpacity onPress={() => setManualModal(false)} style={s.backBtn}>
              <Text style={s.backBtnText}>✕</Text>
            </TouchableOpacity>
            <Text style={s.fullModalTitle}>Manual Bill Entry</Text>
            <TouchableOpacity style={[s.saveBtnHeader, mSaving && { opacity: 0.6 }]} onPress={saveManual} disabled={mSaving}>
              {mSaving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.saveBtnHeaderText}>Save</Text>}
            </TouchableOpacity>
          </View>
          <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
            {[
              { label: 'INVOICE / BILL NO *', key: 'bill_no',    placeholder: 'e.g. W08A500804', caps: 'characters' as const },
              { label: 'STORE CODE (Ret Code) *', key: 'store_code', placeholder: 'e.g. C001584997', caps: 'characters' as const },
              { label: 'NET AMOUNT *',        key: 'amount',     placeholder: '0.00', kbd: 'decimal-pad' as const },
              { label: 'BILL DATE',           key: 'bill_date',  placeholder: 'YYYY-MM-DD' },
            ].map(f => (
              <View key={f.key} style={{ marginBottom: 16 }}>
                <Text style={s.label}>{f.label}</Text>
                <TextInput style={s.formInput}
                  placeholder={f.placeholder} placeholderTextColor={colors.textDim}
                  value={(mForm as any)[f.key]}
                  onChangeText={v => setMForm(p => ({ ...p, [f.key]: v }))}
                  keyboardType={f.kbd || 'default'}
                  autoCapitalize={f.caps || 'none'} />
              </View>
            ))}
            <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 8 }}>
              💡 Store code is the Ret. Code / Customer Code from the bill. It must match a store in the system.
            </Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Owner: Edit D Bill Modal */}
      {isOwner && (
        <Modal visible={!!editItem} transparent animationType="slide" onRequestClose={() => setEditItem(null)}>
          <KeyboardAvoidingView style={s.fullModal} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={s.fullModalHeader}>
              <TouchableOpacity onPress={() => setEditItem(null)} style={s.backBtn}><Text style={s.backBtnText}>✕</Text></TouchableOpacity>
              <Text style={s.fullModalTitle}>✏️ Edit D Bill</Text>
              <TouchableOpacity style={[s.saveBtnHeader, editSaving && { opacity: 0.6 }]} onPress={saveEdit} disabled={editSaving}>
                {editSaving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.saveBtnHeaderText}>Save</Text>}
              </TouchableOpacity>
            </View>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20 }}>
              {[
                { label: 'BILL NUMBER *', key: 'bill_no', caps: 'characters' as const },
                { label: 'AMOUNT *', key: 'amount', kbd: 'decimal-pad' as const },
                { label: 'BILL DATE', key: 'bill_date', placeholder: 'YYYY-MM-DD' },
              ].map(f => (
                <View key={f.key} style={{ marginBottom: 16 }}>
                  <Text style={s.label}>{f.label}</Text>
                  <TextInput style={s.formInput}
                    placeholderTextColor={colors.textDim}
                    value={(editForm as any)[f.key]}
                    onChangeText={v => setEditForm(p => ({ ...p, [f.key]: v }))}
                    keyboardType={f.kbd || 'default'}
                    autoCapitalize={f.caps || 'none'} />
                </View>
              ))}
            </ScrollView>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Owner: Delete D Bill Confirm */}
      {isOwner && (
        <Modal visible={!!delItem} transparent animationType="fade" onRequestClose={() => setDelItem(null)}>
          <View style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: 24 }}>
            <View style={{ backgroundColor: colors.bgCardHigh, borderRadius: 20, padding: 24 }}>
              <Text style={[s.fullModalTitle, { marginBottom: 8 }]}>🗑️ Delete D Bill</Text>
              <Text style={{ color: colors.textMuted, marginBottom: 20 }}>Delete <Text style={{ color: colors.danger, fontWeight: '700' }}>{delItem?.bill_no}</Text>? This cannot be undone.</Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity style={{ flex: 1, height: 48, borderRadius: 14, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }} onPress={() => setDelItem(null)}>
                  <Text style={{ color: colors.textMuted, fontWeight: '600' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={{ flex: 1, backgroundColor: colors.danger, borderRadius: 14, height: 48, alignItems: 'center', justifyContent: 'center', opacity: deleting ? 0.6 : 1 }} onPress={confirmDelItem} disabled={deleting}>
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

function SumChip({ label, value, color }: any) {
  return (
    <View style={s.sumChip}>
      <Text style={[s.sumVal, { color }]}>{value}</Text>
      <Text style={s.sumLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root:             { flex: 1, backgroundColor: colors.bg },
  center:           { flex: 1, alignItems: 'center', justifyContent: 'center' },
  btnRow:           { flexDirection: 'row', margin: 16, gap: 10 },
  searchWrap:       { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 8, backgroundColor: colors.bgInput, borderRadius: 14, paddingHorizontal: 14, height: 46, borderWidth: 1, borderColor: colors.border },
  uploadBtn:        { backgroundColor: colors.accent, borderRadius: 14, height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  uploadIcon:       { fontSize: 20 },
  uploadBtnText:    { color: '#fff', fontWeight: '700', fontSize: 15 },
  manualBtn:        { backgroundColor: colors.bgCard, borderRadius: 14, height: 52, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  manualBtnText:    { color: colors.text, fontWeight: '600', fontSize: 13 },
  summaryRow:       { paddingLeft: 16, paddingRight: 24, paddingBottom: 10, gap: 8 },
  sumChip:          { backgroundColor: colors.bgCard, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8, alignItems: 'center', borderWidth: 1, borderColor: colors.border, minWidth: 60 },
  sumVal:           { fontSize: 18, fontWeight: '800' },
  sumLabel:         { fontSize: 10, color: colors.textMuted },
  clearChip:        { backgroundColor: colors.dangerSoft, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 8, borderWidth: 1, borderColor: colors.danger + '44', justifyContent: 'center', alignItems: 'center', flexDirection: 'row', height: 56 },
  clearChipText:    { color: colors.danger, fontWeight: '600', fontSize: 12, lineHeight: 16 },
  selectAllChip:    { backgroundColor: colors.accentSoft, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 8, borderWidth: 1, borderColor: colors.accent + '44', justifyContent: 'center', alignItems: 'center', height: 56 },
  selectAllChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  empty:            { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
  emptyIcon:        { fontSize: 48, marginBottom: 16 },
  emptyTitle:       { fontSize: 18, fontWeight: '700', color: colors.text, marginBottom: 8 },
  emptyText:        { fontSize: 14, color: colors.textMuted, textAlign: 'center' },
  billCard:         { backgroundColor: colors.bgCard, borderRadius: 14, padding: 14, marginBottom: 8, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  billCardSelected: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  billCardLeft:     { marginRight: 12 },
  checkbox:         { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  checkboxActive:   { backgroundColor: colors.accent, borderColor: colors.accent },
  checkmark:        { color: '#fff', fontSize: 13, fontWeight: '700' },
  billCardBody:     { flex: 1 },
  billNo:           { fontSize: 14, fontWeight: '800', color: colors.accent, fontFamily: 'monospace' },
  storeCode:        { fontSize: 11, color: colors.textDim, fontFamily: 'monospace' },
  storeName:        { fontSize: 13, color: colors.text, fontWeight: '600' },
  billAmt:          { fontSize: 14, fontWeight: '700', color: colors.text },
  billDate:         { fontSize: 11, color: colors.textMuted },
  status:           { fontSize: 11, fontWeight: '700', textAlign: 'right', maxWidth: 80 },
  bottomBar:        { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: colors.bgCardHigh, borderTopWidth: 1, borderTopColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, paddingBottom: 32 },
  selCount:         { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  addBtn:           { backgroundColor: colors.accent, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 },
  addBtnText:       { color: '#fff', fontWeight: '700', fontSize: 13 },
  dummyBtn:         { backgroundColor: colors.bgCard, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, borderWidth: 1, borderColor: colors.border },
  dummyBtnText:     { color: colors.text, fontWeight: '700', fontSize: 13 },
  deleteBtn:        { backgroundColor: colors.dangerSoft, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, borderWidth: 1, borderColor: colors.danger + '44' },
  deleteBtnText:    { color: colors.danger, fontWeight: '700', fontSize: 13 },
  // Tabs
  tabRow:           { flexDirection: 'row', marginHorizontal: 16, marginBottom: 8, gap: 8 },
  tabBtn:           { flex: 1, height: 38, borderRadius: 10, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  tabBtnActive:     { backgroundColor: colors.accent, borderColor: colors.accent },
  tabBtnText:       { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  tabBtnActiveText: { color: '#fff' },
  // Manual modal
  fullModal:        { flex: 1, backgroundColor: colors.bg },
  fullModalHeader:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 52, paddingBottom: 16, backgroundColor: colors.bgCard, borderBottomWidth: 1, borderBottomColor: colors.border },
  backBtn:          { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.bgInput, alignItems: 'center', justifyContent: 'center' },
  backBtnText:      { color: colors.text, fontSize: 16 },
  fullModalTitle:   { fontSize: 17, fontWeight: '700', color: colors.text },
  saveBtnHeader:    { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 8 },
  saveBtnHeaderText:{ color: '#fff', fontWeight: '700', fontSize: 14 },
  label:            { fontSize: 10, fontWeight: '600', color: colors.textDim, letterSpacing: 1.2, marginBottom: 6 },
  formInput:        { backgroundColor: colors.bgInput, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, height: 50, color: colors.text, fontSize: 15 },
});
