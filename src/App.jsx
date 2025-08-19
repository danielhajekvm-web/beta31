import React, { useEffect, useMemo, useState } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getFirestore, collection, onSnapshot, addDoc, serverTimestamp,
  query, where, doc, deleteDoc, updateDoc, setDoc
} from 'firebase/firestore';

import {
  DollarSign, Truck, Plus, Trash2, Edit, Save, X, Briefcase,
  ChevronLeft, ChevronRight, Printer, Search,
  History as HistoryIcon, Upload,
  Settings as SettingsIcon, RotateCcw, CheckCircle2 as CheckCircle2Icon
} from 'lucide-react';

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

const __app_id = import.meta.env.VITE_APP_ID || 'business-manager';
const fbConfigStr = import.meta.env.VITE_FIREBASE_CONFIG || '{}';
let fbConfig = {};
try { fbConfig = JSON.parse(fbConfigStr); } catch(e) { console.warn('Bad FIREBASE_CONFIG JSON'); }

const app = initializeApp(fbConfig);
const db = getFirestore(app);

const Views = {
  TRANSACTIONS: 'TRANSACTIONS',
  RETURNS: 'RETURNS',
  SETTINGS: 'SETTINGS',
};

const currency0 = (n)=> Number(n||0).toLocaleString('cs-CZ',{minimumFractionDigits:0, maximumFractionDigits:0});
const formatPhone = (raw)=> {
  if(!raw) return '';
  const s = (''+raw).replace(/\D+/g,'');
  if (s.startsWith('420') && s.length>=9) {
    const core = s.slice(-9).replace(/(\d{3})(?=\d)/g,'$1 ').trim();
    return '+420 ' + core;
  }
  return s.replace(/(\d{3})(?=\d)/g,'$1 ').trim();
};

export default function App(){
  const [currentView, setCurrentView] = useState(Views.TRANSACTIONS);
  const [transactions, setTransactions] = useState([]);
  const [returnsList, setReturnsList] = useState([]);
  const [sellers, setSellers] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [history, setHistory] = useState([]);
  const [exchangeRate, setExchangeRate] = useState(5.6);
  const [weekOffset, setWeekOffset] = useState(0);

  useEffect(()=>{
    const unsubTransactions = onSnapshot(
      query(collection(db, `/artifacts/${__app_id}/public/data/transactions`)),
      snap => setTransactions(snap.docs.map(d=>({id:d.id, ...d.data()})))
    );
    const unsubReturns = onSnapshot(
      query(collection(db, `/artifacts/${__app_id}/public/data/returns`)),
      snap => setReturnsList(snap.docs.map(d=>({id:d.id, ...d.data()})))
    );
    const unsubSellers = onSnapshot(
      query(collection(db, `/artifacts/${__app_id}/public/data/sellers`)),
      snap => setSellers(snap.docs.map(d=>({id:d.id, ...d.data()})))
    );
    const unsubDrivers = onSnapshot(
      query(collection(db, `/artifacts/${__app_id}/public/data/drivers`)),
      snap => setDrivers(snap.docs.map(d=>({id:d.id, ...d.data()})))
    );
    const unsubHistory = onSnapshot(
      query(collection(db, `/artifacts/${__app_id}/public/data/history`)),
      snap => setHistory(snap.docs.map(d=>({id:d.id, ...d.data()})))
    );
    const unsubSettings = onSnapshot(
      query(collection(db, `/artifacts/${__app_id}/public/data/settings`)),
      snap => {
        const s = snap.docs.map(d=>d.data());
        const r = s.find(x=>x.key==='plnToCzk');
        if(r?.value) setExchangeRate(parseFloat(r.value));
      }
    );
    return ()=>{
      unsubTransactions?.();
      unsubReturns?.();
      unsubSellers?.();
      unsubDrivers?.();
      unsubHistory?.();
      unsubSettings?.();
    };
  },[]);

  const now = new Date();
  const startOfWeek = new Date(now);
  startOfWeek.setDate(startOfWeek.getDate() - (startOfWeek.getDay()||7) + (weekOffset*7));
  startOfWeek.setHours(0,0,0,0);
  const endOfWeek = new Date(startOfWeek); endOfWeek.setDate(endOfWeek.getDate()+7);

  const filteredTransactions = useMemo(()=>{
    return transactions.filter(t=>{
      let d = null;
      if(t.saleDate) d = new Date(t.saleDate);
      else if (t.createdAt && typeof t.createdAt.toDate==='function') d = t.createdAt.toDate();
      if(!d) return false;
      return d>=startOfWeek && d<endOfWeek;
    }).sort((a,b)=> new Date(b.saleDate||0) - new Date(a.saleDate||0));
  },[transactions, weekOffset]);

  const totals = useMemo(()=>{
    const purchase = filteredTransactions.reduce((s,t)=> s + (Number(t.purchasePricePln||0)*Number(exchangeRate||0)), 0);
    const sell = filteredTransactions.reduce((s,t)=> s + Number(t.sellingPriceCzk||0), 0);
    const profit = filteredTransactions.reduce((s,t)=> s + Number(t.netProfitCzk|| (Number(t.sellingPriceCzk||0) - Number(t.purchasePricePln||0)*Number(exchangeRate||0))), 0);
    return {purchase, sell, profit, count: filteredTransactions.length};
  }, [filteredTransactions, exchangeRate]);

  const handleAddToReturns = async (item)=>{
    try{
      await setDoc(
        doc(db, `/artifacts/${__app_id}/public/data/returns`, item.id),
        {
          transactionId: item.id,
          itemName: item.itemName || '',
          note: item.note || '',
          seller: item.seller || '',
          sellingPriceCzk: Number(item.sellingPriceCzk||0),
          deliveryCity: item.deliveryCity || '',
          customerAddress: item.customerAddress || '',
          customerContact: item.customerContact || '',
          customerPhone2: item.customerPhone2 || '',
          returned: false,
          createdAt: serverTimestamp(),
        },
        { merge: true }
      );
      await addDoc(
        collection(db, `/artifacts/${__app_id}/public/data/history`),
        {
          action: 'Přidáno do vrácení',
          docId: item.id,
          details: `Položka '${item.itemName}' přidána do Vrácení starých motorů.`,
          timestamp: serverTimestamp(),
        }
      );
      alert('Přidáno do Vrácení.');
    }catch(e){
      console.error(e);
      alert('Nepodařilo se přidat do Vrácení.');
    }
  };

  const markReturned = async (row)=>{
    try{
      await updateDoc(doc(db, `/artifacts/${__app_id}/public/data/returns`, row.id),{
        returned: true, returnedAt: serverTimestamp()
      });
    }catch(e){ console.error(e); }
  };

  return (
    <div style={{fontFamily:'ui-sans-serif, system-ui', padding:'16px'}}>
      <nav style={{display:'flex', gap:12, marginBottom:16}}>
        <button onClick={()=>setCurrentView(Views.TRANSACTIONS)}>Transakce</button>
        <button onClick={()=>setCurrentView(Views.RETURNS)}>Vrácení</button>
        <button onClick={()=>setCurrentView(Views.SETTINGS)}>Nastavení</button>
      </nav>

      {currentView===Views.TRANSACTIONS && (
        <div>
          {/* Souhrn */}
          <div style={{display:'grid', gridTemplateColumns:'repeat(4, minmax(0,1fr))', gap:12, marginBottom:16}}>
            <div style={{padding:12, background:'#eef2ff', borderRadius:12}}>
              <div>Nákup (CZK)</div>
              <div style={{fontSize:24, fontWeight:700}}>{currency0(totals.purchase)}</div>
            </div>
            <div style={{padding:12, background:'#ecfdf5', borderRadius:12}}>
              <div>Prodej (CZK)</div>
              <div style={{fontSize:24, fontWeight:700}}>{currency0(totals.sell)}</div>
            </div>
            <div style={{padding:12, background:'#fffbeb', borderRadius:12}}>
              <div>Čistý zisk (CZK)</div>
              <div style={{fontSize:24, fontWeight:700}}>{currency0(totals.profit)}</div>
            </div>
            <div style={{padding:12, background:'#f5f5f5', borderRadius:12}}>
              <div>Počet záznamů</div>
              <div style={{fontSize:24, fontWeight:700}}>{totals.count}</div>
            </div>
          </div>

          {/* Tabulka */}
          <table width="100%" cellPadding="8" style={{borderCollapse:'collapse'}}>
            <thead>
              <tr style={{textAlign:'left', borderBottom:'1px solid #ddd'}}>
                <th>Datum prodeje</th>
                <th>Položka</th>
                <th>Značka</th>
                <th>Model</th>
                <th>Poznámka</th>
                <th>Prodejce</th>
                <th>Dodavatel</th>
                <th>Nákup (CZK)</th>
                <th>Prodej (CZK)</th>
                <th>Zisk</th>
                <th>Město</th>
                <th>Adresa zákazníka</th>
                <th>Zák. Tel.</th>
                <th>Akce</th>
              </tr>
            </thead>
            <tbody>
              {filteredTransactions.map(item => (
                <tr key={item.id} style={{borderBottom:'1px solid #eee'}}>
                  <td>{item.saleDate ? new Date(item.saleDate).toLocaleDateString('cs-CZ') : '-'}</td>
                  <td>{item.itemName || '-'}</td>
                  <td>{item.brand || '-'}</td>
                  <td>{item.model || '-'}</td>
                  <td>{item.note || '-'}</td>
                  <td>{item.seller || '-'}</td>
                  <td>{item.supplier || '-'}</td>
                  <td>{currency0(Number(item.purchasePricePln||0)*Number(exchangeRate||0))}</td>
                  <td>{currency0(item.sellingPriceCzk)}</td>
                  <td>{currency0(item.netProfitCzk ?? (Number(item.sellingPriceCzk||0) - Number(item.purchasePricePln||0)*Number(exchangeRate||0)))}</td>
                  <td>{item.deliveryCity || '-'}</td>
                  <td>{item.customerAddress || '-'}</td>
                  <td>
                    <div>{formatPhone(item.customerContact)}</div>
                    {item.customerPhone2 && <div style={{opacity:.8, fontSize:12}}>{formatPhone(item.customerPhone2)}</div>}
                  </td>
                  <td>
                    <button onClick={()=>handleAddToReturns(item)} title="Přidat do vrácení">↺</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {currentView===Views.RETURNS && (
        <div>
          <h2>Vrácení starých motorů</h2>
          <table width="100%" cellPadding="8" style={{borderCollapse:'collapse'}}>
            <thead>
              <tr style={{textAlign:'left', borderBottom:'1px solid #ddd'}}>
                <th>Položka</th><th>Poznámka</th><th>Kdo prodal</th><th>Prodej (Kč)</th><th>Město</th><th>Adresa</th><th>Telefon</th><th>Stav</th>
              </tr>
            </thead>
            <tbody>
              {returnsList.map(row=>(
                <tr key={row.id} style={{borderBottom:'1px solid #eee', background: row.returned ? '#ecfdf5' : 'transparent'}}>
                  <td>{row.itemName||'-'}</td>
                  <td>{row.note||'-'}</td>
                  <td>{row.seller||'-'}</td>
                  <td>{currency0(row.sellingPriceCzk)}</td>
                  <td>{row.deliveryCity||'-'}</td>
                  <td>{row.customerAddress||'-'}</td>
                  <td>
                    <div>{formatPhone(row.customerContact)}</div>
                    {row.customerPhone2 && <div style={{opacity:.8, fontSize:12}}>{formatPhone(row.customerPhone2)}</div>}
                  </td>
                  <td>
                    {!row.returned ? (
                      <button onClick={()=>markReturned(row)}><CheckCircle2Icon size={18}/></button>
                    ) : 'Vráceno'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {currentView===Views.SETTINGS && (
        <div>
          <h2><SettingsIcon style={{verticalAlign:'middle'}}/> Nastavení</h2>
          <div>Aktuální kurz PLN→CZK: <strong>{exchangeRate}</strong></div>
        </div>
      )}
    </div>
  );
}
