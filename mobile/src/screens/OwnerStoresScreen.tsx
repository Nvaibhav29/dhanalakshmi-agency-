// src/screens/OwnerStoresScreen.tsx
import React, { useState, useCallback } from 'react';
import {
  View, Text, FlatList, StyleSheet, TouchableOpacity,
  TextInput, Alert, ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { supabase } from '../lib/supabase';
import { colors } from '../theme/colors';

type Store = { id: string; name: string; store_code: string; route: string; is_active: boolean; };

export default function OwnerStoresScreen() {
  const [stores,   setStores]   = useState<Store[]>([]);
  const [filtered, setFiltered] = useState<Store[]>([]);
  const [search,   setSearch]   = useState('');
  const [loading,  setLoading]  = useState(true);
  const [toggling, setToggling] = useState<string | null>(null);

  const load = async () => {
    const { data } = await supabase.from('stores').select('*').order('route,name');
    setStores(data || []);
    applySearch(data || [], search);
    setLoading(false);
  };

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, []));

  const applySearch = (list: Store[], q: string) => {
    if (!q.trim()) { setFiltered(list); return; }
    const lq = q.toLowerCase();
    setFiltered(list.filter(s =>
      s.name.toLowerCase().includes(lq) ||
      (s.store_code || '').toLowerCase().includes(lq) ||
      (s.route || '').toLowerCase().includes(lq)
    ));
  };

  const onSearch = (q: string) => { setSearch(q); applySearch(stores, q); };

  const toggleActive = (store: Store) => {
    Alert.alert(
      store.is_active ? '⚠️ Deactivate Store' : '✅ Activate Store',
      `${store.is_active ? 'Deactivate' : 'Activate'} "${store.name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Confirm', onPress: async () => {
          setToggling(store.id);
          await supabase.from('stores').update({ is_active: !store.is_active }).eq('id', store.id);
          setToggling(null);
          load();
        }},
      ]
    );
  };

  const byRoute: Record<string, Store[]> = {};
  filtered.forEach(s => {
    const r = s.route || 'No Route';
    if (!byRoute[r]) byRoute[r] = [];
    byRoute[r].push(s);
  });
  const sections = Object.entries(byRoute).sort(([a], [b]) => a.localeCompare(b));

  const activeCount   = stores.filter(s => s.is_active).length;
  const inactiveCount = stores.filter(s => !s.is_active).length;

  return (
    <View style={s.root}>
      {/* Search */}
      <View style={s.searchBox}>
        <Text style={s.searchIcon}>🔍</Text>
        <TextInput
          style={s.searchInput}
          placeholder="Search store, code, route..."
          placeholderTextColor={colors.textDim}
          value={search}
          onChangeText={onSearch}
        />
      </View>

      {/* Summary chips */}
      <View style={s.chips}>
        <View style={[s.chip, { backgroundColor: colors.successSoft }]}>
          <Text style={[s.chipText, { color: colors.success }]}>{activeCount} Active</Text>
        </View>
        <View style={[s.chip, { backgroundColor: colors.dangerSoft }]}>
          <Text style={[s.chipText, { color: colors.danger }]}>{inactiveCount} Inactive</Text>
        </View>
        <View style={[s.chip, { backgroundColor: colors.accentSoft }]}>
          <Text style={[s.chipText, { color: colors.accent }]}>{stores.length} Total</Text>
        </View>
      </View>

      {loading
        ? <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
        : filtered.length === 0
          ? <View style={s.empty}><Text style={s.emptyIcon}>🏪</Text><Text style={s.emptyText}>No stores found</Text></View>
          : (
            <FlatList
              data={sections}
              keyExtractor={([r]) => r}
              contentContainerStyle={{ padding: 16, paddingTop: 8, paddingBottom: 100 }}
              renderItem={({ item: [route, routeStores] }) => (
                <View style={{ marginBottom: 8 }}>
                  <Text style={s.routeLabel}>{route}</Text>
                  {routeStores.map(store => (
                    <View key={store.id} style={[s.storeCard, !store.is_active && s.storeCardInactive]}>
                      <View style={s.storeBody}>
                        <Text style={[s.storeName, !store.is_active && { color: colors.textDim }]}>{store.name}</Text>
                        <Text style={s.storeMeta}>#{store.store_code || '—'} · {store.route || '—'}</Text>
                      </View>
                      <TouchableOpacity
                        style={[s.toggleBtn, store.is_active ? s.toggleBtnActive : s.toggleBtnInactive]}
                        onPress={() => toggleActive(store)}
                        disabled={toggling === store.id}
                      >
                        {toggling === store.id
                          ? <ActivityIndicator color="#fff" size="small" />
                          : <Text style={s.toggleBtnText}>{store.is_active ? 'Active' : 'Inactive'}</Text>
                        }
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}
            />
          )
      }
    </View>
  );
}

const s = StyleSheet.create({
  root:              { flex: 1, backgroundColor: colors.bg },
  searchBox:         { flexDirection: 'row', alignItems: 'center', margin: 16, marginBottom: 8, backgroundColor: colors.bgInput, borderRadius: 14, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, height: 48 },
  searchIcon:        { fontSize: 16, marginRight: 8 },
  searchInput:       { flex: 1, color: colors.text, fontSize: 15 },
  chips:             { flexDirection: 'row', paddingHorizontal: 16, gap: 8, marginBottom: 4 },
  chip:              { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 5 },
  chipText:          { fontSize: 12, fontWeight: '700' },
  routeLabel:        { fontSize: 11, fontWeight: '700', color: colors.textDim, letterSpacing: 1.2, marginBottom: 6, marginTop: 8, textTransform: 'uppercase' },
  storeCard:         { backgroundColor: colors.bgCard, borderRadius: 14, padding: 14, marginBottom: 6, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  storeCardInactive: { opacity: 0.5 },
  storeBody:         { flex: 1 },
  storeName:         { fontSize: 14, fontWeight: '700', color: colors.text },
  storeMeta:         { fontSize: 11, color: colors.textMuted, marginTop: 2, fontFamily: 'monospace' },
  toggleBtn:         { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7, minWidth: 72, alignItems: 'center' },
  toggleBtnActive:   { backgroundColor: colors.success },
  toggleBtnInactive: { backgroundColor: colors.bgInput, borderWidth: 1, borderColor: colors.border },
  toggleBtnText:     { fontSize: 12, fontWeight: '700', color: '#fff' },
  empty:             { alignItems: 'center', padding: 40 },
  emptyIcon:         { fontSize: 48, marginBottom: 12 },
  emptyText:         { fontSize: 14, color: colors.textMuted },
});
