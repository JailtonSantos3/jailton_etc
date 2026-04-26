/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  Package as PackageIcon, 
  Trash2, 
  Send, 
  RefreshCw, 
  LogOut, 
  Truck, 
  MapPin, 
  Calendar,
  MessageCircle,
  Clock,
  User as UserIcon,
  Search,
  FileText
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  collection, 
  query, 
  where, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  serverTimestamp,
  orderBy
} from 'firebase/firestore';
import { db } from './lib/firebase';
import { AuthProvider, useAuth } from './components/AuthProvider';
import { Package } from './types';
import { cn, handleFirestoreError } from './lib/utils';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { generateTrackingUpdate, simulateTrackingInfo } from './services/geminiService';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

function AppContent() {
  const { user, signIn, logout, loading } = useAuth();
  const [packages, setPackages] = useState<Package[]>([]);
  const [newTrackingCode, setNewTrackingCode] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newRecipientPhone, setNewRecipientPhone] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [isRefreshing, setIsRefreshing] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setPackages([]);
      return;
    }

    const path = 'packages';
    const q = query(
      collection(db, path),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const pkgs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Package[];
      setPackages(pkgs);
    }, (error) => {
      handleFirestoreError(error, 'list', path);
    });

    return unsubscribe;
  }, [user]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newTrackingCode || !newDescription) return;

    const path = 'packages';
    try {
      const info = await simulateTrackingInfo(newTrackingCode);
      
      await addDoc(collection(db, path), {
        trackingCode: newTrackingCode.toUpperCase(),
        description: newDescription,
        recipientPhone: newRecipientPhone || '',
        status: info.status || 'Objeto postado',
        location: info.location || 'Agência dos Correios',
        history: info.history || [],
        lastUpdate: new Date().toISOString(),
        userId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setNewTrackingCode('');
      setNewDescription('');
      setNewRecipientPhone('');
    } catch (error) {
      handleFirestoreError(error, 'create', path);
    }
  };

  const handleUpdate = async (pkg: Package) => {
    setIsRefreshing(pkg.id);
    const path = `packages/${pkg.id}`;
    try {
      const info = await simulateTrackingInfo(pkg.trackingCode);
      await updateDoc(doc(db, 'packages', pkg.id), {
        status: info.status,
        location: info.location,
        history: info.history || pkg.history || [],
        lastUpdate: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, 'update', path);
    } finally {
      setIsRefreshing(null);
    }
  };

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = async (id: string) => {
    if (deletingId !== id) {
      setDeletingId(id);
      setTimeout(() => setDeletingId(null), 3000); // Reset after 3 seconds
      return;
    }

    const path = `packages/${id}`;
    try {
      await deleteDoc(doc(db, 'packages', id));
      setDeletingId(null);
    } catch (error) {
      handleFirestoreError(error, 'delete', path);
    }
  };

  const handleSendWhatsapp = async (pkg: Package) => {
    const message = await generateTrackingUpdate(pkg.trackingCode, pkg.description, `${pkg.status} em ${pkg.location}`);
    const phone = pkg.recipientPhone.replace(/\D/g, '');
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  const handleDownloadPDF = async (pkg: Package) => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    
    // Header background
    doc.setFillColor(15, 23, 42); // brand-black
    doc.rect(0, 0, pageWidth, 40, 'F');
    
    // Brand Text
    doc.setTextColor(249, 115, 22); // brand-orange
    doc.setFontSize(24);
    doc.setFont('helvetica', 'bold');
    doc.text('JAILTON DOS CORREIOS', pageWidth / 2, 20, { align: 'center' });
    
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(10);
    doc.text('RELATÓRIO DE RASTREAMENTO LOGÍSTICO', pageWidth / 2, 30, { align: 'center' });

    // Divider
    doc.setDrawColor(249, 115, 22);
    doc.setLineWidth(1);
    doc.line(20, 50, pageWidth - 20, 50);

    // Main Info
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('Informações da Encomenda', 20, 65);
    
    doc.setFontSize(11);
    doc.setFont('helvetica', 'normal');
    doc.text(`Descrição: ${pkg.description}`, 20, 75);
    doc.text(`Código de Rastreio: ${pkg.trackingCode}`, 20, 82);
    doc.text(`Status Atual: ${pkg.status}`, 20, 89);
    doc.text(`Localização: ${pkg.location}`, 20, 96);
    doc.text(`Última Atualização no Sistema: ${format(new Date(pkg.lastUpdate), "dd/MM/yyyy HH:mm")}`, 20, 103);

    // History Table
    if (pkg.history && pkg.history.length > 0) {
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text('Histórico de Movimentações', 20, 120);
      
      let y = 130;
      doc.setFontSize(9);
      
      pkg.history.forEach((event, index) => {
        if (y > 270) {
          doc.addPage();
          y = 20;
        }
        
        // Event indicator
        doc.setFillColor(249, 115, 22);
        doc.circle(22, y, 1.5, 'F');
        
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        const dateStr = event.timestamp ? format(new Date(event.timestamp), "dd/MM - HH:mm") : '--';
        doc.text(`${dateStr} | ${event.status}`, 26, y + 1);
        
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 116, 139);
        doc.text(`Local: ${event.location}`, 26, y + 6);
        
        y += 15;
      });
    }

    // Footer
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text('Gerado automaticamente por Jailton dos Correios Logistics AI', pageWidth / 2, 285, { align: 'center' });

    doc.save(`rastreio-${pkg.trackingCode}.pdf`);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-brand-black-deep flex items-center justify-center">
        <div className="text-brand-orange flex flex-col items-center gap-4">
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
          >
            <RefreshCw className="size-12" />
          </motion.div>
          <p className="font-bold text-lg animate-pulse uppercase tracking-widest">Aguarde o Jailton...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-brand-black-deep flex flex-col items-center justify-center p-6 relative overflow-hidden">
        <div className="absolute top-0 right-0 size-96 bg-brand-orange/10 blur-[120px] rounded-full -mr-48 -mt-48" />
        <div className="absolute bottom-0 left-0 size-96 bg-brand-orange/5 blur-[120px] rounded-full -ml-48 -mb-48" />
        
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-md w-full bg-brand-black p-10 rounded-[2rem] shadow-soft border border-white/5 text-center relative z-10"
        >
          <div className="inline-flex p-6 bg-brand-orange/10 rounded-full mb-8 text-brand-orange ring-1 ring-brand-orange/20">
            <Truck className="size-16" />
          </div>
          <h1 className="text-4xl font-black text-white mb-4 tracking-tight uppercase italic">
            Jailton dos <span className="text-brand-orange">Correios</span>
          </h1>
          <p className="text-gray-400 font-medium mb-10 leading-relaxed">
            Logística moderna, rápida e amigável. <br/>Suas encomendas em boas mãos! 📦🔥
          </p>
          <button
            onClick={signIn}
            className="w-full bg-brand-orange text-white py-5 rounded-2xl font-black text-xl hover:bg-brand-orange-dark hover:shadow-[0_0_20px_rgba(249,115,22,0.4)] transition-all flex items-center justify-center gap-3 active:scale-95 uppercase tracking-tighter"
          >
            <UserIcon className="size-6" />
            Entrar com Google
          </button>
        </motion.div>
      </div>
    );
  }

  const filteredPackages = packages.filter(p => 
    p.description.toLowerCase().includes(searchTerm.toLowerCase()) || 
    p.trackingCode.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-brand-black-deep text-white flex flex-col font-sans">
      {/* Dark Header */}
      <header className="bg-brand-black px-6 py-6 border-b border-white/5 sticky top-0 z-20 shadow-xl">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="bg-brand-orange px-3 py-2 rounded-xl text-white shadow-[0_0_15px_rgba(249,115,22,0.3)]">
              <PackageIcon className="size-8" />
            </div>
            <div>
              <h1 className="text-xl font-black text-white tracking-widest leading-none">JAILTON</h1>
              <span className="text-[10px] font-black text-brand-orange uppercase tracking-[0.2em]">Logística Corredor</span>
            </div>
          </div>
          
          <div className="flex items-center gap-6">
            <div className="hidden sm:flex flex-col items-end">
              <span className="text-sm font-black text-white uppercase tracking-tight">{user.displayName}</span>
              <span className="text-[10px] text-gray-400 font-bold flex items-center gap-2 uppercase tracking-widest">
                <Calendar className="size-3 text-brand-orange" /> {format(new Date(), "dd 'DE' MMM", { locale: ptBR })}
              </span>
            </div>
            <button 
              onClick={logout}
              className="p-3 text-gray-500 hover:text-brand-orange hover:bg-brand-orange/5 rounded-2xl transition-all border border-transparent hover:border-brand-orange/20"
              title="Sair"
            >
              <LogOut className="size-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto p-6 md:p-10 flex flex-col gap-12">
        
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          
          {/* Form Side */}
          <div className="lg:col-span-4 space-y-8">
            <div className="bg-brand-black p-8 rounded-[2rem] shadow-soft border border-white/5 ring-1 ring-white/5">
              <div className="flex items-center gap-3 mb-8">
                <div className="bg-brand-orange/10 p-2 rounded-xl text-brand-orange">
                  <Plus className="size-5" />
                </div>
                <h2 className="font-black text-lg text-white uppercase tracking-tight">Nova Entrega</h2>
              </div>

              <form onSubmit={handleRegister} className="space-y-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-brand-orange uppercase ml-1 tracking-widest">Conteúdo</label>
                  <input 
                    type="text" 
                    required
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="O que tem dentro?" 
                    className="w-full bg-brand-black-soft border-2 border-transparent focus:border-brand-orange/30 rounded-2xl p-4 text-sm font-bold text-white focus:outline-none transition-all placeholder:text-white/10"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-brand-orange uppercase ml-1 tracking-widest">Rastreamento</label>
                  <input 
                    type="text" 
                    required
                    value={newTrackingCode}
                    onChange={(e) => setNewTrackingCode(e.target.value)}
                    placeholder="AB123456789BR" 
                    className="w-full bg-brand-black-soft border-2 border-transparent focus:border-brand-orange/30 rounded-2xl p-4 text-sm font-black text-white focus:outline-none transition-all placeholder:text-white/10 uppercase"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-brand-orange uppercase ml-1 tracking-widest">WhatsApp Link</label>
                  <input 
                    type="tel" 
                    value={newRecipientPhone}
                    onChange={(e) => setNewRecipientPhone(e.target.value)}
                    placeholder="55XXXXXXXXXXX" 
                    className="w-full bg-brand-black-soft border-2 border-transparent focus:border-brand-orange/30 rounded-2xl p-4 text-sm font-bold text-white focus:outline-none transition-all placeholder:text-white/10"
                  />
                </div>

                <button className="w-full bg-brand-orange text-white font-black py-5 rounded-2xl shadow-[0_10px_20px_rgba(249,115,22,0.2)] hover:bg-brand-orange-dark hover:shadow-[0_15px_30px_rgba(249,115,22,0.3)] hover:-translate-y-1 active:scale-95 transition-all mt-4 uppercase tracking-widest">
                  Cadastrar Agora
                </button>
              </form>
            </div>

            <div className="bg-brand-orange/5 p-6 rounded-3xl border border-brand-orange/10 flex items-center gap-5">
              <div className="bg-brand-orange p-3 rounded-2xl shadow-lg ring-2 ring-brand-orange/20">
                <Truck className="size-6 text-white" />
              </div>
              <p className="text-xs font-bold text-gray-400 leading-relaxed uppercase tracking-tighter italic">
                Sua encomenda monitorada<br/>por <span className="text-brand-orange">Jailton dos Correios</span>.
              </p>
            </div>
          </div>

          {/* List Side */}
          <div className="lg:col-span-8 flex flex-col gap-8">
            <div className="relative group">
              <Search className="absolute left-6 top-1/2 -translate-y-1/2 text-white/20 group-focus-within:text-brand-orange transition-colors size-6" />
              <input 
                type="text" 
                placeholder="BUSCAR NA MINHA LOGÍSTICA..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-brand-black border border-white/5 shadow-soft rounded-[2rem] py-6 pl-16 pr-8 focus:outline-none focus:ring-2 focus:ring-brand-orange/20 transition-all font-black text-xl text-white placeholder:text-white/5"
              />
            </div>

            <div className="space-y-6 pb-20">
              <AnimatePresence mode="popLayout">
                {filteredPackages.length === 0 ? (
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="bg-brand-black rounded-[3rem] p-20 flex flex-col items-center text-center gap-8 shadow-soft border border-white/5 ring-1 ring-white/5"
                  >
                    <div className="bg-white/5 p-10 rounded-full text-white/10 ring-1 ring-white/10">
                      <PackageIcon className="size-20" />
                    </div>
                    <div>
                      <p className="text-2xl font-black text-white uppercase tracking-widest italic">Logística Vazia</p>
                      <p className="text-gray-500 text-sm mt-3 font-bold uppercase tracking-tighter">Use o formulário para adicionar.</p>
                    </div>
                  </motion.div>
                ) : (
                  filteredPackages.map((pkg) => (
                    <motion.div 
                      layout
                      key={pkg.id}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      className="bg-brand-black rounded-[2.5rem] p-8 shadow-soft border border-white/5 ring-1 ring-white/5 flex flex-col gap-8 group hover:ring-brand-orange/30 transition-all"
                    >
                      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                        <div className="flex-1">
                          <div className="flex items-center gap-4 mb-3">
                            <h4 className="font-black text-3xl text-white tracking-tighter uppercase italic">{pkg.description}</h4>
                            <span className="bg-brand-orange/10 text-brand-orange text-[10px] font-black px-4 py-1 rounded-full uppercase tracking-[0.2em] ring-1 ring-brand-orange/20">{pkg.trackingCode}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-6 text-[10px] font-black text-gray-500 uppercase tracking-widest">
                            <span className="flex items-center gap-2"><Clock className="size-4 text-brand-orange/50" /> {format(new Date(pkg.lastUpdate), "HH:mm '•' dd/MM", { locale: ptBR })}</span>
                            <span className="flex items-center gap-2"><MapPin className="size-4 text-brand-orange/50" /> {pkg.location}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <button 
                            onClick={() => handleUpdate(pkg)}
                            disabled={isRefreshing === pkg.id}
                            className={cn(
                              "p-4 rounded-2xl transition-all bg-white/5 text-gray-400 hover:text-brand-orange hover:bg-brand-orange/10 border border-transparent hover:border-brand-orange/20 shadow-lg",
                              isRefreshing === pkg.id && "bg-brand-orange/10 text-brand-orange border-brand-orange/20"
                            )}
                            title="Atualizar Status"
                          >
                            <RefreshCw className={cn("size-6", isRefreshing === pkg.id && "animate-spin")} />
                          </button>
                          <button 
                            onClick={() => handleDownloadPDF(pkg)}
                            className="p-4 rounded-2xl transition-all bg-white/5 text-gray-400 hover:text-brand-orange hover:bg-brand-orange/10 border border-transparent hover:border-brand-orange/20 shadow-lg"
                            title="Salvar como PDF"
                          >
                            <FileText className="size-6" />
                          </button>
                          <button 
                            onClick={() => handleDelete(pkg.id)}
                            className={cn(
                              "p-4 rounded-2xl transition-all shadow-lg border border-transparent",
                              deletingId === pkg.id 
                                ? "bg-red-500 text-white animate-pulse border-red-400" 
                                : "bg-white/5 text-gray-400 hover:text-red-500 hover:bg-red-500/10 hover:border-red-500/20"
                            )}
                            title={deletingId === pkg.id ? "Clique de novo para excluir" : "Excluir"}
                          >
                            <Trash2 className="size-6" />
                          </button>
                        </div>
                      </div>

                      <div className="bg-brand-black-soft rounded-[2rem] p-8 flex items-center justify-between group-hover:bg-brand-orange/5 transition-colors border border-white/5">
                        <div className="flex items-center gap-6">
                          <div className="bg-brand-orange p-4 rounded-2xl text-white shadow-lg ring-1 ring-white/10">
                            <Truck className="size-8" />
                          </div>
                          <div>
                            <p className="text-[10px] font-black text-brand-orange uppercase tracking-[0.3em] mb-2 opacity-50">Logística Jailton:</p>
                            <p className="font-black text-white text-2xl uppercase tracking-tighter leading-tight italic">{pkg.status}</p>
                          </div>
                        </div>
                        {pkg.history && pkg.history.length > 0 && (
                          <button 
                            onClick={() => setShowHistory(showHistory === pkg.id ? null : pkg.id)}
                            className="text-[10px] font-black text-brand-orange uppercase tracking-widest hover:underline"
                          >
                            {showHistory === pkg.id ? 'Fechar' : 'Ver Histórico'}
                          </button>
                        )}
                      </div>

                      {showHistory === pkg.id && pkg.history && (
                        <motion.div 
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="space-y-4 pt-2"
                        >
                          {pkg.history.map((event, idx) => (
                            <div key={idx} className="flex gap-4 items-start pl-4 border-l-2 border-brand-orange/20 relative">
                              <div className="absolute -left-1.5 top-1 size-3 rounded-full bg-brand-orange shadow-[0_0_8px_rgba(249,115,22,0.6)]" />
                              <div className="flex-1">
                                <p className="text-xs font-black text-white uppercase tracking-tight">{event.status}</p>
                                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">{event.location}</p>
                                {event.timestamp && (
                                  <p className="text-[9px] text-brand-orange/50 font-black mt-1">
                                    {format(new Date(event.timestamp), "dd/MM HH:mm", { locale: ptBR })}
                                  </p>
                                )}
                              </div>
                            </div>
                          ))}
                        </motion.div>
                      )}

                      <button 
                        onClick={() => handleSendWhatsapp(pkg)}
                        className="w-full bg-brand-whatsapp text-white py-6 rounded-[1.5rem] font-black text-xl flex items-center justify-center gap-4 hover:shadow-[0_0_30px_rgba(34,197,94,0.3)] hover:-translate-y-1 active:scale-95 transition-all shadow-xl group/wa overflow-hidden relative uppercase tracking-tighter h-20"
                      >
                         <div className="absolute inset-0 bg-white/10 translate-x-[-100%] group-hover/wa:translate-x-[100%] transition-transform duration-700 ease-in-out" />
                        <MessageCircle className="size-8" />
                        Notificar via WhatsApp
                        <Send className="size-5 opacity-0 group-hover/wa:opacity-100 group-hover/wa:translate-x-2 transition-all" />
                      </button>
                    </motion.div>
                  ))
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </main>

      <footer className="py-20 text-center border-t border-white/5 bg-brand-black/50">
        <p className="text-gray-600 text-[10px] font-black uppercase tracking-[0.4em] italic opacity-50">
          Operado por Jailton dos Correios & Inteligência Artificial
        </p>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
