import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { UploadCloud, FileText, Search, FileImage, FileStack, RefreshCw, FolderOpen, Settings, Trash2, CheckSquare, CheckCircle } from 'lucide-react';

const API_BASE = '/api';

function App() {
  const [documents, setDocuments] = useState([]);
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('pending'); // 'pending' | 'history'
  const [mainTab, setMainTab] = useState('file-archive'); // 'file-archive' | 'invoice-archive' | 'settings'
  const [archivedDocs, setArchivedDocs] = useState([]);
  const [archivedInvoicesCount, setArchivedInvoicesCount] = useState(0);
  const [isHistoryRefreshing, setIsHistoryRefreshing] = useState(false);
  const [historyFilters, setHistoryFilters] = useState({
    buyer: '',
    doc_type: 'All',
    date_start: '',
    date_end: ''
  });
  const [isCropOcrMode, setIsCropOcrMode] = useState(false);
  const [cropBox, setCropBox] = useState(null);
  const [dragStartPos, setDragStartPos] = useState(null);
  const [showFieldsMenu, setShowFieldsMenu] = useState(null);
  const [isCropOcrLoading, setIsCropOcrLoading] = useState(false);
  const [cropImageAspectRatio, setCropImageAspectRatio] = useState(null);
  
  const prevPendingRef = React.useRef(0);
  const imgRef = React.useRef(null);

  // Selection states
  const [selectedIds, setSelectedIds] = useState([]);
  // Context menu state
  const [contextMenu, setContextMenu] = useState({ visible: false, x: 0, y: 0, docId: null });
  // Archive directory path state
  const [archiveDir, setArchiveDir] = useState('');
  const [invoiceArchiveDir, setInvoiceArchiveDir] = useState('');
  
  // Archive Review Modal State
  const [archiveModal, setArchiveModal] = useState({ visible: false, doc: null, queue: [], index: -1, fields: {} });

  const [candidateContracts, setCandidateContracts] = useState([]);
  const [selectedContractId, setSelectedContractId] = useState(null);
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const [ledgerStatus, setLedgerStatus] = useState({ status: 'ok', message: '' });
  const [documentTypes, setDocumentTypes] = useState(['Contract', 'Invoice', 'Delivery Note', 'Payment Receipt Voucher', 'Other']);
  const [contractTypes, setContractTypes] = useState(['Contract', 'Sales Contract']);
  const [showTypesManager, setShowTypesManager] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [isSavingTypes, setIsSavingTypes] = useState(false);

  // Invoice states
  const [invoiceSubdirs, setInvoiceSubdirs] = useState([]);
  const [selectedSubdir, setSelectedSubdir] = useState('');
  const [customSubdir, setCustomSubdir] = useState('');
  const [invoiceLogs, setInvoiceLogs] = useState([]);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [invoiceSelectedIds, setInvoiceSelectedIds] = useState([]);
  const [invoiceFormFields, setInvoiceFormFields] = useState({});

  // Image zoom and pan states
  const [zoomScale, setZoomScale] = useState(1);
  const [zoomOffset, setZoomOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

  useEffect(() => {
    fetchDocuments();
    fetchSettings();
    fetchInvoiceSubdirs();
    fetchArchivedInvoicesCount();
    // Poll for status updates every 5 seconds
    const interval = setInterval(() => {
      fetchDocuments();
      fetchArchivedInvoicesCount();
      if (activeTab === 'history') {
        fetchArchivedDocuments();
      }
    }, 5000);
    
    // Request Notification permission
    if (window.Notification && Notification.permission === 'default') {
      Notification.requestPermission();
    }
    
    // Prevent default browser behavior on file drag/drop to stop navigation
    const preventDefault = (e) => e.preventDefault();
    window.addEventListener('dragover', preventDefault);
    window.addEventListener('drop', preventDefault);
    
    // Close context menu on click elsewhere
    const closeMenu = () => setContextMenu({ visible: false, x: 0, y: 0, docId: null });
    window.addEventListener('click', closeMenu);
    
    return () => {
      clearInterval(interval);
      window.removeEventListener('dragover', preventDefault);
      window.removeEventListener('drop', preventDefault);
      window.removeEventListener('click', closeMenu);
    };
  }, [activeTab]);

  // Desktop notification effect
  useEffect(() => {
    const currentPending = documents.filter(d => d.status === 'pending').length;
    if (prevPendingRef.current > 0 && currentPending === 0) {
      if (window.Notification && Notification.permission === 'granted') {
        new Notification('Smart Document Management Center', {
          body: 'All uploaded documents have finished parsing！',
          requireInteraction: false
        });
      }
    }
    prevPendingRef.current = currentPending;
  }, [documents]);

  // Load archived documents
  const fetchArchivedDocuments = async (showFeedback = false) => {
    if (showFeedback) setIsHistoryRefreshing(true);
    try {
      const res = await axios.get(`${API_BASE}/documents/archived`, {
        params: {
          buyer: historyFilters.buyer,
          doc_type: historyFilters.doc_type,
          date_start: historyFilters.date_start ? historyFilters.date_start.replace(/\D/g, '') : '',
          date_end: historyFilters.date_end ? historyFilters.date_end.replace(/\D/g, '') : '',
          _t: Date.now()
        }
      });
      setArchivedDocs(res.data);
    } catch (err) {
      console.error('Failed to fetch archived documents', err);
    } finally {
      if (showFeedback) {
        setTimeout(() => setIsHistoryRefreshing(false), 600);
      }
    }
  };

  const fetchArchivedInvoicesCount = async () => {
    try {
      const res = await axios.get(`${API_BASE}/documents/archived`, {
        params: { doc_type: 'Invoice', _t: Date.now() }
      });
      setArchivedInvoicesCount(res.data.length);
    } catch (err) {
      console.error('Failed to fetch archived invoices count', err);
    }
  };

  useEffect(() => {
    if (activeTab === 'history') {
      fetchArchivedDocuments();
    }
  }, [activeTab, historyFilters.buyer, historyFilters.doc_type, historyFilters.date_start, historyFilters.date_end]);

  const handleCropOcrSubmit = async (fieldName) => {
    if (!cropBox) return;
    setIsCropOcrLoading(true);
    try {
      const res = await axios.post(`${API_BASE}/documents/${archiveModal.doc.id}/crop-ocr`, {
        x: cropBox.x,
        y: cropBox.y,
        width: cropBox.w,
        height: cropBox.h
      });
      const recognizedText = res.data.text;
      
      // Update form field
      handleArchiveFieldChange(fieldName, recognizedText);
    } catch (err) {
      alert('Region recognition failed, please try again。');
    } finally {
      setIsCropOcrLoading(false);
      setCropBox(null);
      setShowFieldsMenu(null);
    }
  };

  const handleCropMouseDown = (e) => {
    e.preventDefault();
    // Shift key, right click (button 2) or middle click (button 1) triggers pan/drag scroll
    if (e.shiftKey || e.button === 2 || e.button === 1) {
      setIsDragging(true);
      setDragStart({ x: e.clientX - zoomOffset.x, y: e.clientY - zoomOffset.y });
      return;
    }
    const rect = imgRef.current ? imgRef.current.getBoundingClientRect() : e.currentTarget.getBoundingClientRect();
    const startX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const startY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setDragStartPos({ x: startX, y: startY });
    setCropBox({ x: startX, y: startY, w: 0, h: 0 });
    setShowFieldsMenu(null);
  };

  const handleCropMouseMove = (e) => {
    if (isDragging) {
      setZoomOffset({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y
      });
      return;
    }
    if (!dragStartPos) return;
    const rect = imgRef.current ? imgRef.current.getBoundingClientRect() : e.currentTarget.getBoundingClientRect();
    const currentX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const currentY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const x = Math.min(dragStartPos.x, currentX);
    const y = Math.min(dragStartPos.y, currentY);
    const w = Math.max(0.001, Math.abs(dragStartPos.x - currentX));
    const h = Math.max(0.001, Math.abs(dragStartPos.y - currentY));
    setCropBox({ x, y, w, h });
  };

  const handleCropMouseUp = (e) => {
    if (isDragging) {
      setIsDragging(false);
      return;
    }
    if (!dragStartPos) return;
    setDragStartPos(null);
    if (cropBox && cropBox.w > 0.01 && cropBox.h > 0.01) {
      setShowFieldsMenu({
        x: e.clientX,
        y: e.clientY
      });
    } else {
      setCropBox(null);
    }
  };

  const fetchCandidateContracts = async () => {
    if (archiveModal.visible && !contractTypes.includes(archiveModal.fields.document_type)) {
      const buyer = archiveModal.fields['Buyer/Purchaser'] || '';
      const amount = archiveModal.fields['Total Amount (Tax Included)'] || '';
      const date = archiveModal.fields['Signing/Invoice Date'] || '';
      const products = archiveModal.fields['Product Details'] || '';
      try {
        const res = await axios.get(`${API_BASE}/documents/candidate-contracts`, {
          params: { buyer, amount, date_str: date, products, _t: Date.now() }
        });
        setCandidateContracts(res.data.candidates);
        
        // Prioritize already auto-linked contract if it exists in the candidates list
        const autoLinkedId = archiveModal.doc?.link_contract_id;
        if (autoLinkedId && res.data.candidates.some(c => c.id === autoLinkedId)) {
          setSelectedContractId(autoLinkedId);
        } else {
          setSelectedContractId(res.data.recommended_id);
        }
      } catch (err) {
        console.error('Failed to fetch candidate contracts', err);
      }
    }
  };


  useEffect(() => {
    if (archiveModal.visible && !contractTypes.includes(archiveModal.fields.document_type)) {
      fetchCandidateContracts();
    } else {
      setCandidateContracts([]);
      setSelectedContractId(null);
    }
  }, [
    archiveModal.visible, 
    archiveModal.fields.document_type, 
    archiveModal.fields['Buyer/Purchaser'], 
    archiveModal.fields['Total Amount (Tax Included)'],
    archiveModal.fields['Signing/Invoice Date'],
    archiveModal.fields['Product Details']
  ]);

  const checkDetailsDuplicate = async () => {
    if (archiveModal.visible) {
      const buyer = archiveModal.fields['Buyer/Purchaser'] || '';
      const seller = archiveModal.fields['Seller/Vendor'] || '';
      const amount = archiveModal.fields['Total Amount (Tax Included)'] || '';
      const products = archiveModal.fields['Product Details'] || '';
      const doc_id = archiveModal.doc?.id;
      try {
        const res = await axios.post(`${API_BASE}/documents/check-details-duplicate`, {
          doc_id,
          buyer,
          seller,
          amount,
          products
        });
        setDuplicateWarning(res.data.warning);
      } catch (err) {
        console.error('Failed to check details duplicate', err);
      }
    } else {
      setDuplicateWarning(null);
    }
  };

  useEffect(() => {
    checkDetailsDuplicate();
  }, [
    archiveModal.visible,
    archiveModal.fields['Buyer/Purchaser'],
    archiveModal.fields['Seller/Vendor'],
    archiveModal.fields['Total Amount (Tax Included)'],
    archiveModal.fields['Product Details']
  ]);


  const fetchDocuments = async (showFeedback = false) => {
    if (showFeedback) {
      setIsRefreshing(true);
    }
    try {
      const res = await axios.get(`${API_BASE}/documents`, {
        params: { _t: Date.now() }
      });
      if (Array.isArray(res.data)) {
        setDocuments(res.data);
      } else {
        console.error('Unexpected /documents response (not an array). Is the backend running on :8000 and the /api proxy configured?', res.data);
      }
      // Use functional state updater to avoid stale closure of selectedDoc inside setInterval
      setSelectedDoc(prev => {
        if (!prev) return null;
        const updated = res.data.find(d => d.id === prev.id);
        return updated || prev;
      });

      // Fetch ledger status in parallel/background to notify user of lock status
      try {
        const statusRes = await axios.get(`${API_BASE}/settings/ledger-status`);
        setLedgerStatus(statusRes.data);
      } catch (err) {
        console.error('Failed to fetch ledger status', err);
      }
    } catch (err) {
      console.error('Failed to fetch documents', err);
    } finally {
      if (showFeedback) {
        setTimeout(() => {
          setIsRefreshing(false);
        }, 600);
      }
    }
  };

  const fetchSettings = async () => {
    try {
      const res = await axios.get(`${API_BASE}/settings`, {
        params: { _t: Date.now() }
      });
      setArchiveDir(res.data.archive_dir);
      setInvoiceArchiveDir(res.data.invoice_archive_dir || '');
      if (res.data.document_types) {
        setDocumentTypes(res.data.document_types);
      }
      if (res.data.contract_types) {
        setContractTypes(res.data.contract_types);
      }
    } catch (err) {
      console.error('Failed to fetch settings', err);
    }
  };

  const fetchInvoiceSubdirs = async () => {
    try {
      const res = await axios.get(`${API_BASE}/settings/invoice-subdirs`, {
        params: { _t: Date.now() }
      });
      setInvoiceSubdirs(res.data || []);
      if (res.data && res.data.length > 0 && !selectedSubdir) {
        setSelectedSubdir(res.data[0]);
      }
    } catch (err) {
      console.error('Failed to fetch invoice subdirs', err);
    }
  };

  const addInvoiceLog = (message) => {
    const time = new Date().toLocaleTimeString();
    setInvoiceLogs(prev => [...prev, `[${time}] ${message}`]);
  };

  const handleArchiveInvoice = async (doc) => {
    const targetDir = customSubdir.trim() || selectedSubdir;
    if (!targetDir) {
      alert("Please select or enter a target personal archive folder first！");
      return;
    }
    
    let fields = { ...invoiceFormFields };
    if (doc.id !== selectedInvoice?.id) {
      try {
        fields = JSON.parse(doc.extracted_data || '{}');
      } catch(e) {
        fields = {};
      }
    }
    
    addInvoiceLog(`Archiving Invoice: ${doc.filename} -> ${targetDir}...`);
    try {
      const res = await axios.post(`${API_BASE}/documents/${doc.id}/archive`, {
        document_type: "Invoice",
        extracted_data: JSON.stringify(fields),
        summary: `Invoice archived, placed in ${targetDir}`,
        link_contract_id: null,
        personal_dir: targetDir
      });
      addInvoiceLog(`[Success] Archive Invoice: ${doc.filename} -> Rename To: ${res.data.filename}`);
      
      setDocuments(prev => prev.filter(d => d.id !== doc.id));
      if (selectedInvoice?.id === doc.id) {
        setSelectedInvoice(null);
      }
      setInvoiceSelectedIds(prev => prev.filter(id => id !== doc.id));
      fetchInvoiceSubdirs();
      fetchArchivedInvoicesCount();
    } catch (err) {
      console.error(err);
      const errMsg = err.response?.data?.detail || err.message;
      addInvoiceLog(`[ERROR] Archive Invoice ${doc.filename} Failed: ${errMsg}`);
      alert(errMsg);
    }
  };

  const handleBulkArchiveInvoices = async () => {
    const targetDir = customSubdir.trim() || selectedSubdir;
    if (!targetDir) {
      alert("Please select or enter a target personal archive folder first！");
      return;
    }
    
    const toArchive = documents.filter(d => d.source === 'invoice_archive' && !d.is_archived && invoiceSelectedIds.includes(d.id));
    if (toArchive.length === 0) {
      alert("Please select an invoice to archive first！");
      return;
    }
    
    addInvoiceLog(`====== Start Batch Archiving (${toArchive.length} invoice(s)) ======`);
    for (const doc of toArchive) {
      let fields = {};
      try {
        fields = JSON.parse(doc.extracted_data || '{}');
      } catch(e) {}
      
      addInvoiceLog(`Archiving: ${doc.filename}...`);
      try {
        const res = await axios.post(`${API_BASE}/documents/${doc.id}/archive`, {
          document_type: "Invoice",
          extracted_data: JSON.stringify(fields),
          summary: `Invoice archived, placed in ${targetDir}`,
          link_contract_id: null,
          personal_dir: targetDir
        });
        addInvoiceLog(`[Success] ${doc.filename} -> ${res.data.filename}`);
        setDocuments(prev => prev.filter(d => d.id !== doc.id));
      } catch (err) {
        addInvoiceLog(`[Failed] ${doc.filename}: ${err.response?.data?.detail || err.message}`);
      }
    }
    addInvoiceLog(`====== Batch archiving finished ======`);
    setSelectedInvoice(null);
    setInvoiceSelectedIds([]);
    fetchInvoiceSubdirs();
    fetchArchivedInvoicesCount();
  };

  const handleSelectInvoice = (doc) => {
    setSelectedInvoice(doc);
    let ext = {};
    try {
      ext = JSON.parse(doc.extracted_data || '{}');
    } catch(e) {}
    
    setInvoiceFormFields({
      "Contract/Invoice Number": ext["Contract/Invoice Number"] || "",
      "Seller/Vendor": ext["Seller/Vendor"] || "",
      "Buyer/Purchaser": ext["Buyer/Purchaser"] || "",
      "Signing/Invoice Date": ext["Signing/Invoice Date"] || "",
      "Total Amount (Tax Included)": ext["Total Amount (Tax Included)"] || "",
      "Invoice Content": ext["Invoice Content"] || ext["Product Details"] || ""
    });
    
    setZoomScale(1);
    setZoomOffset({ x: 0, y: 0 });
  };

  const handleDeleteDoc = async (docId) => {
    try {
      await axios.delete(`${API_BASE}/documents/${docId}`);
      setDocuments(prev => prev.filter(d => d.id !== docId));
      if (selectedInvoice?.id === docId) {
        setSelectedInvoice(null);
      }
      setInvoiceSelectedIds(prev => prev.filter(id => id !== docId));
    } catch (err) {
      const errMsg = err.response?.data?.detail || 'Delete failed';
      alert(errMsg);
    }
  };

  const handleInvoiceUpload = async (e) => {
    const files = Array.from(e.target.files || e.dataTransfer?.files || []);
    if (files.length === 0) return;
    
    setIsUploading(true);
    addInvoiceLog(`====== Start Uploading Invoices (${files.length} file(s)) ======`);
    
    let validFiles = files.filter(file => file.type.includes('image') || file.type.includes('pdf'));
    if (validFiles.length === 0) {
      alert('Only image or PDF format supported！');
      setIsUploading(false);
      return;
    }

    for (const file of validFiles) {
      addInvoiceLog(`Uploading: ${file.name}...`);
      const formData = new FormData();
      formData.append('file', file);
      
      try {
        const res = await axios.post(`${API_BASE}/upload?source=invoice_archive`, formData, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        addInvoiceLog(`[Success] Upload ${file.name}，Submitted for Background OCR。`);
        setDocuments(prev => {
          if (prev.some(d => d.id === res.data.id)) return prev;
          return [res.data, ...prev];
        });
      } catch (err) {
        addInvoiceLog(`[Failed] Upload ${file.name}: ${err.response?.data?.detail || err.message}`);
      }
    }
    
    setIsUploading(false);
    addInvoiceLog(`====== Upload Complete ======`);
  };

  const handleInvoiceDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (isUploading) return;
    await handleInvoiceUpload(e);
  };

  const handleSaveDocumentTypes = async (newDocTypes, newContractTypes) => {
    setIsSavingTypes(true);
    try {
      const res = await axios.post(`${API_BASE}/settings/document-types`, {
        document_types: newDocTypes,
        contract_types: newContractTypes
      });
      if (res.data.document_types) setDocumentTypes(res.data.document_types);
      if (res.data.contract_types) setContractTypes(res.data.contract_types);
    } catch (err) {
      console.error('Failed to save document types', err);
      alert('Failed to save document type：' + (err.response?.data?.detail || err.message));
    } finally {
      setIsSavingTypes(false);
    }
  };

  const handleAddDocumentType = () => {
    const trimmed = newTypeName.trim();
    if (!trimmed) return;
    if (documentTypes.includes(trimmed)) {
      alert('This file type already exists！');
      return;
    }
    const updated = [...documentTypes, trimmed];
    setDocumentTypes(updated);
    setNewTypeName('');
    handleSaveDocumentTypes(updated, contractTypes);
  };

  const handleRemoveDocumentType = (typeName) => {
    const defaultTypes = ['Contract', 'Invoice', 'Delivery Note', 'Payment Receipt Voucher', 'Other'];
    if (defaultTypes.includes(typeName)) {
      alert('Built-in default document type cannot be deleted！');
      return;
    }
    if (!window.confirm(`Are you sure you want to delete the file type "${typeName}" ?？`)) return;
    
    const updatedDocs = documentTypes.filter(t => t !== typeName);
    const updatedContracts = contractTypes.filter(t => t !== typeName);
    
    setDocumentTypes(updatedDocs);
    setContractTypes(updatedContracts);
    handleSaveDocumentTypes(updatedDocs, updatedContracts);
  };

  const handleToggleContractType = (typeName) => {
    let updated;
    if (contractTypes.includes(typeName)) {
      if (typeName === 'Contract' || typeName === 'Sales Contract') {
        alert('Built-in contract type cannot be unchecked！');
        return;
      }
      updated = contractTypes.filter(t => t !== typeName);
    } else {
      updated = [...contractTypes, typeName];
    }
    setContractTypes(updated);
    handleSaveDocumentTypes(documentTypes, updated);
  };

  const getDocStatus = (doc) => {
    if (doc.status === 'pending') {
      return { text: doc.progress_status || 'Recognizing...', className: 'doc-type-Unknown' };
    }
    if (doc.status === 'failed') {
      return { text: 'Processing Failed', className: 'doc-type-Processing-Failed' };
    }
    
    if (doc.is_archived) {
      if (doc.document_type === 'Contract' || doc.document_type === 'Sales Contract') {
        return { text: 'Archived', className: 'doc-type-archived' };
      }
      if (doc.document_type === 'Payment Receipt Voucher' || doc.document_type === 'Payment Received') {
        return { text: 'Payment Received', className: 'doc-type-archived-payment' };
      }
      if (doc.document_type === 'Delivery Note' || doc.document_type === 'Receiving Note') {
        let extracted = {};
        try {
          extracted = JSON.parse(doc.extracted_data || '{}');
        } catch(e) {}
        const isReceived = extracted['Receipt Status'] === 'Received';
        return { 
          text: isReceived ? 'Received' : 'Not Received', 
          className: isReceived ? 'doc-type-archived-received' : 'doc-type-archived-not-received' 
        };
      }
      return { text: 'Archived', className: 'doc-type-archived' };
    }
    
    return { text: doc.document_type, className: getDocTypeClass(doc.document_type) };
  };

  const handleToggleReceipt = async (docId) => {
    try {
      const res = await axios.post(`${API_BASE}/documents/${docId}/toggle-receipt`);
      setDocuments(prev => prev.map(d => d.id === docId ? res.data : d));
      setSelectedDoc(prev => prev?.id === docId ? res.data : prev);
      setArchiveModal(prev => {
        if (prev.visible && prev.doc?.id === docId) {
          let extracted = {};
          try {
            extracted = JSON.parse(res.data.extracted_data || '{}');
          } catch(e) {}
          return {
            ...prev,
            doc: res.data,
            fields: {
              ...prev.fields,
              'Receipt Status': extracted['Receipt Status'] || 'Not Received'
            }
          };
        }
        return prev;
      });
    } catch (err) {
      alert('Failed to update receipt status');
    }
  };


  const handleChooseDir = async () => {
    try {
      const res = await axios.get(`${API_BASE}/settings/choose-dir`);
      if (res.data.status === 'success') {
        setArchiveDir(res.data.archive_dir);
        fetchDocuments(); // Refresh documents from new dir if any
      }
    } catch (err) {
      alert('Failed to select folder');
    }
  };

  const handleOpenFolder = async () => {
    try {
      await axios.get(`${API_BASE}/settings/open-folder`);
    } catch (err) {
      alert('Unable to open folder, the path may not exist。');
    }
  };

  const handleChooseInvoiceDir = async () => {
    try {
      const res = await axios.get(`${API_BASE}/settings/choose-invoice-dir`);
      if (res.data.status === 'success') {
        setInvoiceArchiveDir(res.data.invoice_archive_dir);
      }
    } catch (err) {
      alert('Failed to select folder');
    }
  };

  const handleOpenInvoiceFolder = async () => {
    try {
      await axios.get(`${API_BASE}/settings/open-invoice-folder`);
    } catch (err) {
      alert('Unable to open folder, the path may not exist。');
    }
  };

  const uploadMultipleFiles = async (files) => {
    setIsUploading(true);
    let failedFiles = [];
    let uploadedDocs = [];

    try {
      const uploadPromises = files.map(async (file) => {
        const formData = new FormData();
        formData.append('file', file);
        try {
          const res = await axios.post(`${API_BASE}/upload?source=file_archive`, formData, {
            headers: { 'Content-Type': 'multipart/form-data' }
          });
          return { success: true, doc: res.data };
        } catch (err) {
          const errMsg = err.response?.data?.detail || 'Recognition failed, please check your local environment。';
          return { success: false, name: file.name, error: errMsg };
        }
      });

      const results = await Promise.all(uploadPromises);
      
      results.forEach(res => {
        if (res.success) {
          uploadedDocs.push(res.doc);
        } else {
          failedFiles.push(`${res.name}: ${res.error}`);
        }
      });

      fetchDocuments();
      if (uploadedDocs.length > 0) {
        setSelectedDoc(uploadedDocs[uploadedDocs.length - 1]);
      }
      if (failedFiles.length > 0) {
        alert(`The following files failed to upload：\n` + failedFiles.join('\n'));
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileUpload = async (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;
    
    let validFiles = files.filter(file => file.type.includes('image') || file.type.includes('pdf'));
    if (validFiles.length === 0) {
      alert('Only image or PDF format supported！');
      e.target.value = '';
      return;
    }

    // Duplicate detection querying the backend
    try {
      const dupCheckPromises = validFiles.map(async (file) => {
        try {
          const res = await axios.get(`${API_BASE}/documents/check-duplicate`, {
            params: { filename: file.name, _t: Date.now() }
          });
          return { name: file.name, exists: res.data.exists };
        } catch (err) {
          const localExists = documents.some(doc => doc.filename === file.name);
          return { name: file.name, exists: localExists };
        }
      });
      const results = await Promise.all(dupCheckPromises);
      const duplicateNames = results.filter(r => r.exists).map(r => r.name);
      
      if (duplicateNames.length > 0) {
        const proceed = confirm(
          `The following files were found to already exist in the system database (pending or archived)：\n${duplicateNames.map(n => `· ${n}`).join('\n')}\n\nAre you sure you want to upload duplicates?？\nClick【Confirm】This will force a duplicate upload；\nClick【Cancel】Only files that don't already exist will be uploaded automatically。`
        );
        if (!proceed) {
          validFiles = validFiles.filter(file => !duplicateNames.includes(file.name));
          if (validFiles.length === 0) {
            e.target.value = '';
            return;
          }
        }
      }
    } catch (err) {
      console.error("Duplicate check failed", err);
    }
    
    await uploadMultipleFiles(validFiles);
    e.target.value = ''; // Reset input
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (isUploading) return;
    
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;
    
    let validFiles = files.filter(file => file.type.includes('image') || file.type.includes('pdf'));
    if (validFiles.length === 0) {
      alert('Only image or PDF format supported！');
      return;
    }

    // Duplicate detection querying the backend
    try {
      const dupCheckPromises = validFiles.map(async (file) => {
        try {
          const res = await axios.get(`${API_BASE}/documents/check-duplicate`, {
            params: { filename: file.name, _t: Date.now() }
          });
          return { name: file.name, exists: res.data.exists };
        } catch (err) {
          const localExists = documents.some(doc => doc.filename === file.name);
          return { name: file.name, exists: localExists };
        }
      });
      const results = await Promise.all(dupCheckPromises);
      const duplicateNames = results.filter(r => r.exists).map(r => r.name);
      
      if (duplicateNames.length > 0) {
        const proceed = confirm(
          `The following files were found to already exist in the system database (pending or archived)：\n${duplicateNames.map(n => `· ${n}`).join('\n')}\n\nAre you sure you want to upload duplicates?？\nClick【Confirm】This will force a duplicate upload；\nClick【Cancel】Only files that don't already exist will be uploaded automatically。`
        );
        if (!proceed) {
          validFiles = validFiles.filter(file => !duplicateNames.includes(file.name));
          if (validFiles.length === 0) {
            return;
          }
        }
      }
    } catch (err) {
      console.error("Duplicate check failed", err);
    }
    
    await uploadMultipleFiles(validFiles);
  };

  // Deletion logic
  const deleteSingle = async (docId) => {
    if (!confirm('Are you sure you want to delete this document?？')) return;
    try {
      await axios.delete(`${API_BASE}/documents/${docId}`);
      setSelectedDoc(prev => prev?.id === docId ? null : prev);
      setSelectedIds(prev => prev.filter(id => id !== docId));
      fetchDocuments();
    } catch (err) {
      const errMsg = err.response?.data?.detail || 'Delete failed';
      alert(errMsg);
    }
  };

  const deleteSelected = async () => {
    if (selectedIds.length === 0) return;
    if (!confirm(`Are you sure you want to delete the selected ${selectedIds.length}  document(s)?？`)) return;
    try {
      await axios.post(`${API_BASE}/documents/bulk-delete`, { ids: selectedIds });
      setSelectedDoc(prev => selectedIds.includes(prev?.id) ? null : prev);
      setSelectedIds([]);
      fetchDocuments();
    } catch (err) {
      const errMsg = err.response?.data?.detail || 'Batch delete failed';
      alert(errMsg);
    }
  };

  // Selection toggle
  const toggleSelect = (docId, e) => {
    e.stopPropagation(); // Stop clicking checkbox from selecting the document detail view
    if (selectedIds.includes(docId)) {
      setSelectedIds(prev => prev.filter(id => id !== docId));
    } else {
      setSelectedIds(prev => [...prev, docId]);
    }
  };

  const handleSelectAll = () => {
    const nonInvoiceDocs = documents.filter(d => d.source !== 'invoice_archive');
    if (selectedIds.length === nonInvoiceDocs.length) {
      setSelectedIds([]); // deselect all
    } else {
      setSelectedIds(nonInvoiceDocs.map(d => d.id)); // select all
    }
  };

  // Context Menu Trigger
  const handleContextMenu = (e, docId) => {
    e.preventDefault();
    e.stopPropagation();
    
    // If the right-clicked item is not in selection, select it exclusively
    if (!selectedIds.includes(docId)) {
      setSelectedIds([docId]);
    }
    
    setContextMenu({
      visible: true,
      x: e.clientX,
      y: e.clientY,
      docId
    });
  };

  // Archive modal handlers
  const handleOpenArchiveModal = (doc, queue = [], index = -1) => {
    // Reset zoom and pan states when opening modal or switching document
    setZoomScale(1);
    setZoomOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setIsCropOcrMode(false);
    setCropBox(null);
    setShowFieldsMenu(null);
    setCropImageAspectRatio(null);

    let extracted = {};
    if (doc.extracted_data) {
      try {
        extracted = JSON.parse(doc.extracted_data);
      } catch (err) {}
    }
    setArchiveModal({
      visible: true,
      doc,
      queue,
      index,
      fields: {
        document_type: doc.document_type || 'Contract',
        summary: doc.summary || '',
        'Contract/Invoice Number': extracted['Contract/Invoice Number'] || '',
        'Seller/Vendor': extracted['Seller/Vendor'] || '',
        'Buyer/Purchaser': extracted['Buyer/Purchaser'] || '',
        'Signing/Invoice Date': extracted['Signing/Invoice Date'] || '',
        'Total Amount (Tax Included)': extracted['Total Amount (Tax Included)'] || '',
        'Product Details': extracted['Product Details'] || '',
        'Seal Status': (() => {
          let val = extracted['Seal Status'] || 'Unable to Confirm';
          if (val.includes('Both Parties Sealed') && !val.includes('Contract in effect')) {
            return 'Both parties sealed, contract in effect';
          }
          return val;
        })(),
        'Notes': extracted['Notes'] || '',
        'Receipt Status': extracted['Receipt Status'] || 'Not Received',
      }
    });
  };

  const handleMouseDown = (e) => {
    if (zoomScale <= 1) return;
    e.preventDefault();
    setIsDragging(true);
    setDragStart({ x: e.clientX - zoomOffset.x, y: e.clientY - zoomOffset.y });
  };

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    setZoomOffset({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleWheel = (e) => {
    // Zoom on wheel (prevent default page scroll inside modal)
    e.preventDefault();
    const zoomIntensity = 0.1;
    let newScale = zoomScale;
    if (e.deltaY < 0) {
      newScale = Math.min(zoomScale + zoomIntensity, 4.0);
    } else {
      newScale = Math.max(zoomScale - zoomIntensity, 0.5);
    }
    
    if (newScale <= 1) {
      setZoomOffset({ x: 0, y: 0 });
    }
    setZoomScale(newScale);
  };

  const handleArchiveFieldChange = (key, value) => {
    setArchiveModal(prev => ({
      ...prev,
      fields: {
        ...prev.fields,
        [key]: value
      }
    }));
  };

  const handleToggleSealStatus = (status) => {
    const currentVal = archiveModal.fields['Seal Status'] || 'Unable to Confirm';
    let selected = currentVal.split(/[,;\s]+/).map(s => s.trim()).filter(s => s);
    
    const GroupA = ['Not Sealed', 'Single-Party Sealed', 'Both Parties Sealed', 'Unable to Confirm'];
    const GroupB = ['Contract in effect'];
    
    if (GroupA.includes(status)) {
      if (selected.includes(status)) {
        selected = selected.filter(s => s !== status);
      } else {
        selected = selected.filter(s => !GroupA.includes(s));
        selected.push(status);
        if (status === 'Both Parties Sealed' && !selected.includes('Contract in effect')) {
          selected.push('Contract in effect');
        }
      }
    } else if (GroupB.includes(status)) {
      if (selected.includes(status)) {
        selected = selected.filter(s => s !== status);
      } else {
        selected.push(status);
      }
    }
    
    if (selected.length === 0) {
      selected = ['Unable to Confirm'];
    }
    
    const order = ['Not Sealed', 'Single-Party Sealed', 'Both Parties Sealed', 'Contract in effect', 'Unable to Confirm'];
    selected.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    
    handleArchiveFieldChange('Seal Status', selected.join(', '));
  };

  const isStatusSelected = (status) => {
    const currentVal = archiveModal.fields['Seal Status'] || 'Unable to Confirm';
    const selected = currentVal.split(/[,;\s]+/).map(s => s.trim()).filter(s => s);
    return selected.includes(status);
  };

  const handleBulkArchiveStart = () => {
    const archivableDocs = selectedIds
      .map(id => documents.find(d => d.id === id))
      .filter(doc => doc && doc.status === 'processed' && !doc.is_archived);
      
    if (archivableDocs.length === 0) {
      alert('None of the selected documents can be archived (they must be fully parsed and not yet archived)！');
      return;
    }
    
    // Sort queue by priority: Contract -> Delivery Note -> Payment Receipt Voucher -> Invoice
    const priority = {
      'Contract': 1,
      'Sales Contract': 1,
      'Delivery Note': 2,
      'Receiving Note': 2,
      'Payment Receipt Voucher': 3,
      'Payment Received': 3,
      'Invoice': 4
    };
    
    archivableDocs.sort((a, b) => {
      const pA = priority[a.document_type] || 999;
      const pB = priority[b.document_type] || 999;
      return pA - pB;
    });
    
    handleOpenArchiveModal(archivableDocs[0], archivableDocs, 0);
  };

  const handleArchiveCancel = () => {
    setArchiveModal({ visible: false, doc: null, queue: [], index: -1, fields: {} });
    setIsCropOcrMode(false);
    setCropBox(null);
    setShowFieldsMenu(null);
    setCropImageAspectRatio(null);
  };

  const handleArchiveSkip = () => {
    const { queue, index } = archiveModal;
    if (queue && index >= 0 && index < queue.length - 1) {
      const nextIndex = index + 1;
      const nextDoc = queue[nextIndex];
      handleOpenArchiveModal(nextDoc, queue, nextIndex);
    } else {
      setArchiveModal({ visible: false, doc: null, queue: [], index: -1, fields: {} });
      setIsCropOcrMode(false);
      setCropBox(null);
      setShowFieldsMenu(null);
      setCropImageAspectRatio(null);
      fetchDocuments();
      setSelectedIds([]);
      alert('Batch archiving process finished。');
    }
  };

  const handleArchiveSubmit = async () => {
    const { doc, queue, index, fields } = archiveModal;
    const updatedExtracted = {
      'Contract/Invoice Number': fields['Contract/Invoice Number'],
      'Seller/Vendor': fields['Seller/Vendor'],
      'Buyer/Purchaser': fields['Buyer/Purchaser'],
      'Signing/Invoice Date': fields['Signing/Invoice Date'],
      'Total Amount (Tax Included)': fields['Total Amount (Tax Included)'],
      'Product Details': fields['Product Details'],
      'Seal Status': fields['Seal Status'],
      'Notes': fields['Notes'],
      'Receipt Status': fields['Receipt Status'] || 'Not Received',
    };

    
    const payload = {
      document_type: fields.document_type,
      summary: fields.summary,
      extracted_data: JSON.stringify(updatedExtracted),
      link_contract_id: selectedContractId
    };

    try {
      const res = await axios.post(`${API_BASE}/documents/${doc.id}/archive`, payload);
      
      if (queue && index >= 0 && index < queue.length - 1) {
        const nextIndex = index + 1;
        const nextDoc = queue[nextIndex];
        handleOpenArchiveModal(nextDoc, queue, nextIndex);
      } else {
        setArchiveModal({ visible: false, doc: null, queue: [], index: -1, fields: {} });
        setIsCropOcrMode(false);
        setCropBox(null);
        setShowFieldsMenu(null);
        setCropImageAspectRatio(null);
        fetchDocuments();
        setSelectedDoc(res.data);
        setSelectedIds([]);
        alert('Archived successfully! Data has been recorded in the local ledger。');
      }
    } catch (err) {
      const errMsg = err.response?.data?.detail || 'Archiving failed, please try again。';
      alert(errMsg);
    }
  };

  const getDocTypeClass = (type) => {
    if (!type) return 'doc-type-Unknown';
    if (type.includes('Invoice')) return 'doc-type-Invoice';
    if (type.includes('Contract')) return 'doc-type-Contract';
    if (type.includes('Delivery Note') || type.includes('Voucher')) return 'doc-type-Delivery-Note';
    if (type === 'Processing Failed') return 'doc-type-Processing-Failed';
    return 'doc-type-Unknown';
  };

  const renderExtractedData = (dataStr) => {
    try {
      const data = JSON.parse(dataStr);
      // Omit full text preview for cleaner render
      const cleanData = { ...data };
      delete cleanData["Full Text Recognition Preview"];
      
      return (
        <div className="json-view">
          {JSON.stringify(cleanData, null, 2)}
        </div>
      );
    } catch {
      return <p>{dataStr}</p>;
    }
  };

  const nonInvoiceDocs = documents.filter(d => d.source !== 'invoice_archive');

  return (
    <div className="main-app-wrapper" style={{ display: "flex", minHeight: "100vh", background: "var(--bg-gradient)", color: "var(--text-main)", fontFamily: "Inter, sans-serif" }}>
      {/* Left Sidebar */}
      <div className="sidebar" style={{
        width: '85px',
        background: 'var(--surface)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderRight: '1px solid var(--surface-border)',
        display: 'flex',
        flexDirection: 'column',
        padding: '1.5rem 0.4rem',
        boxShadow: 'var(--shadow-glass)',
        flexShrink: 0,
        alignItems: 'center'
      }}>
        {/* Logo / Brand */}
        <div style={{ marginBottom: '2rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.3rem' }}>
          <div style={{
            background: 'linear-gradient(135deg, var(--primary) 0%, var(--secondary) 100%)',
            color: 'white',
            borderRadius: '10px',
            width: '40px',
            height: '40px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: 'var(--shadow-md)',
            flexShrink: 0
          }}>
            <FileStack size={22} />
          </div>
          <span style={{
            fontSize: '0.7rem',
            fontWeight: 700,
            color: 'var(--primary)',
            fontFamily: 'Outfit, sans-serif',
            textAlign: 'center',
            marginTop: '0.2rem',
            whiteSpace: 'nowrap'
          }}>
            Smart Documents
          </span>
        </div>

        {/* Nav Links */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem', width: '100%', alignItems: 'center' }}>
          <button 
            onClick={() => setMainTab('file-archive')}
            className={`btn ${mainTab === 'file-archive' ? 'btn-primary' : 'btn-secondary'}`}
            style={{
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0.8rem 0.2rem',
              borderRadius: '8px',
              width: '70px',
              height: '70px',
              transition: 'var(--transition)',
              border: mainTab === 'file-archive' ? 'none' : '1px solid transparent',
              background: mainTab === 'file-archive' ? 'var(--primary)' : 'transparent',
              color: mainTab === 'file-archive' ? 'white' : 'var(--text-main)',
              boxShadow: mainTab === 'file-archive' ? 'var(--shadow-md)' : 'none',
              gap: '6px'
            }}
          >
            <FileStack size={20} />
            <span style={{ fontSize: '0.72rem', fontWeight: 600, whiteSpace: 'nowrap' }}>File Archiving</span>
          </button>

          <button 
            onClick={() => setMainTab('invoice-archive')}
            className={`btn ${mainTab === 'invoice-archive' ? 'btn-primary' : 'btn-secondary'}`}
            style={{
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0.8rem 0.2rem',
              borderRadius: '8px',
              width: '70px',
              height: '70px',
              transition: 'var(--transition)',
              border: mainTab === 'invoice-archive' ? 'none' : '1px solid transparent',
              background: mainTab === 'invoice-archive' ? 'var(--primary)' : 'transparent',
              color: mainTab === 'invoice-archive' ? 'white' : 'var(--text-main)',
              boxShadow: mainTab === 'invoice-archive' ? 'var(--shadow-md)' : 'none',
              gap: '6px'
            }}
          >
            <FileText size={20} />
            <span style={{ fontSize: '0.72rem', fontWeight: 600, whiteSpace: 'nowrap' }}>Invoice Archiving</span>
          </button>

          <button 
            onClick={() => setMainTab('settings')}
            className={`btn ${mainTab === 'settings' ? 'btn-primary' : 'btn-secondary'}`}
            style={{
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0.8rem 0.2rem',
              borderRadius: '8px',
              width: '70px',
              height: '70px',
              transition: 'var(--transition)',
              border: mainTab === 'settings' ? 'none' : '1px solid transparent',
              background: mainTab === 'settings' ? 'var(--primary)' : 'transparent',
              color: mainTab === 'settings' ? 'white' : 'var(--text-main)',
              boxShadow: mainTab === 'settings' ? 'var(--shadow-md)' : 'none',
              gap: '6px'
            }}
          >
            <Settings size={20} />
            <span style={{ fontSize: '0.72rem', fontWeight: 600, whiteSpace: 'nowrap' }}>Settings</span>
          </button>
        </div>
      </div>
      {/* Right Content Area */}
      <div className="content-area" style={{ flex: 1, padding: "2rem", overflowY: "auto", display: "flex", flexDirection: "column", gap: "1.5rem", maxHeight: "100vh" }}>
        {mainTab === "file-archive" && (
          <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
{/* Ledger Lock Warning Banner */}
      {ledgerStatus && ledgerStatus.status === 'locked' && (
        <div style={{
          background: 'rgba(255, 152, 0, 0.1)',
          borderLeft: '4px solid #ff9800',
          padding: '0.8rem 1.2rem',
          borderRadius: '8px',
          marginBottom: '1rem',
          color: '#e67e22',
          fontSize: '0.85rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
          boxShadow: '0 4px 6px rgba(0,0,0,0.05)',
          animation: 'slideIn 0.3s ease'
        }}>
          <span style={{ fontSize: '1.2rem', flexShrink: 0 }}>⚠️</span>
          <div>
            <strong style={{ fontWeight: 600 }}>Ledger Sync Blocked：</strong>
            {ledgerStatus.message || 'The local ledger (Ledger.xlsx) is currently open in Excel or another program and cannot be updated. Please close the Excel file and try again！'}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="tab-container" style={{ marginTop: '0.5rem' }}>
        <button 
          className={`tab-btn ${activeTab === 'pending' ? 'active' : ''}`}
          onClick={() => { setActiveTab('pending'); setSelectedDoc(null); }}
        >
          Pending Documents ({nonInvoiceDocs.filter(d => !d.is_archived).length})
        </button>
        <button 
          className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => { setActiveTab('history'); setSelectedDoc(null); fetchArchivedDocuments(); }}
        >
          Archive History
        </button>
      </div>

      <main className="main-layout">
        {/* Left Column: List & Upload / Search */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>

          {activeTab === 'pending' ? (
            <>
              <div className="card glass">
                {(() => {
                  const pendingDocs = nonInvoiceDocs.filter(d => d.status === 'pending');
                  const totalUnarchived = nonInvoiceDocs.filter(d => !d.is_archived).length;
                  const completedUnarchived = nonInvoiceDocs.filter(d => !d.is_archived && d.status !== 'pending').length;
                  const percent = totalUnarchived > 0 ? Math.round((completedUnarchived / totalUnarchived) * 100) : 100;
                  
                  return (
                    <label 
                      className={`upload-area ${isUploading ? 'active' : ''}`}
                      onDragOver={handleDragOver}
                      onDrop={handleDrop}
                      style={{ padding: pendingDocs.length > 0 ? '1.5rem 2rem' : '3rem 2rem' }}
                    >
                      {pendingDocs.length > 0 && (
                        <div 
                          onClick={(e) => e.stopPropagation()}
                          style={{ 
                            width: '100%', 
                            background: 'rgba(79, 70, 229, 0.04)', 
                            border: '1px solid rgba(79, 70, 229, 0.15)', 
                            padding: '0.8rem 1rem', 
                            borderRadius: '10px', 
                            marginBottom: '1.2rem',
                            boxSizing: 'border-box',
                            textAlign: 'left'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.4rem', color: 'var(--primary)' }}>
                            <span>⏳ Running Offline OCR Recognition...</span>
                            <span>{completedUnarchived}/{totalUnarchived} ({percent}%)</span>
                          </div>
                          <div style={{ background: 'rgba(0,0,0,0.06)', height: '6px', borderRadius: '3px', overflow: 'hidden', position: 'relative' }}>
                            <div 
                              className="progress-shimmer animate-pulse"
                              style={{ 
                                background: 'linear-gradient(to right, var(--primary), var(--secondary))', 
                                width: `${percent}%`, 
                                height: '100%', 
                                borderRadius: '3px',
                                transition: 'width 0.4s ease-out'
                              }}
                            />
                          </div>
                        </div>
                      )}
                      
                      <input 
                        type="file" 
                        style={{ display: 'none' }} 
                        onChange={handleFileUpload}
                        accept="image/*,application/pdf"
                        disabled={isUploading}
                        multiple
                      />
                      {isUploading ? (
                        <div className="spinner"></div>
                      ) : (
                        <UploadCloud className="upload-icon" />
                      )}
                      <h3>{isUploading ? 'Uploading and Recognizing...' : 'Click or Drag Files to Upload'}</h3>
                      <p className="app-subtitle">Supports PDF, JPG, PNG formats</p>
                    </label>
                  );
                })()}
              </div>

              <div className="card glass">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                  <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <FileStack size={20} className="upload-icon" style={{width: 20, height: 20}} />
                    Document List
                  </h3>
                  
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    {selectedIds.length > 0 && (
                      <>
                        <button 
                          onClick={handleBulkArchiveStart}
                          className="btn-primary"
                          style={{ border: 'none', cursor: 'pointer', color: 'white', padding: '0.4rem 0.8rem', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.8rem' }}
                        >
                          <CheckCircle size={14} /> One-Click Archive ({
                            selectedIds.filter(id => {
                              const doc = nonInvoiceDocs.find(d => d.id === id);
                              return doc && doc.status === 'processed' && !doc.is_archived;
                            }).length
                          })
                        </button>
                        <button 
                          onClick={deleteSelected}
                          style={{ background: 'var(--accent)', border: 'none', cursor: 'pointer', color: 'white', padding: '0.4rem 0.8rem', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.8rem' }}
                        >
                          <Trash2 size={14} /> Delete ({selectedIds.length})
                        </button>
                      </>
                    )}
                    <button 
                      onClick={handleOpenFolder} 
                      style={{ background: 'var(--primary)', border: 'none', cursor: 'pointer', color: 'white', padding: '0.4rem 0.8rem', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.8rem' }}
                    >
                      <FolderOpen size={14} /> Open Local Ledger
                    </button>
                    <button onClick={() => fetchDocuments(true)} style={{background: 'none', border: 'none', cursor: 'pointer', color: 'var(--primary)'}} title="Refresh List" disabled={isRefreshing}>
                      <RefreshCw size={16} className={isRefreshing ? 'spin-animation' : ''} />
                    </button>
                  </div>
                </div>
                
                {nonInvoiceDocs.length > 0 && (
                  <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.8rem', fontSize: '0.85rem' }}>
                    <button 
                      onClick={handleSelectAll} 
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--primary)', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.2rem' }}
                    >
                      <CheckSquare size={14} /> 
                      {selectedIds.length === nonInvoiceDocs.length ? 'Deselect All' : 'Select All'}
                    </button>
                  </div>
                )}

                <div className={`doc-list ${isRefreshing ? 'doc-list-loading' : ''}`}>
                  {nonInvoiceDocs.length === 0 && <p style={{color: 'var(--text-muted)', textAlign: 'center'}}>No Documents</p>}
                  {nonInvoiceDocs.map(doc => (
                    <div 
                      key={doc.id} 
                      className={`doc-item ${selectedDoc?.id === doc.id ? 'active' : ''}`}
                      onClick={() => setSelectedDoc(doc)}
                      onContextMenu={(e) => handleContextMenu(e, doc.id)}
                    >
                      <div className="doc-info">
                        <input 
                          type="checkbox" 
                          className="doc-item-checkbox"
                          checked={selectedIds.includes(doc.id)}
                          onChange={(e) => toggleSelect(doc.id, e)}
                          onClick={(e) => e.stopPropagation()}
                        />
                        
                        {doc.file_type.includes('pdf') ? <FileText size={20} color="var(--primary)" /> : <FileImage size={20} color="var(--primary)" />}
                        <div>
                          <h4 style={{fontSize: '0.9rem', marginBottom: '0.2rem'}}>{doc.filename}</h4>
                          <div style={{display: 'flex', flexDirection: 'column', gap: '0.2rem'}}>
                            <p style={{fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap'}}>
                              <span>{new Date(doc.upload_time).toLocaleString()}</span>
                              {(() => {
                                try {
                                    const ext = JSON.parse(doc.extracted_data || '{}');
                                    if (ext.duplicate_warning) {
                                      return (
                                        <span style={{ fontSize: '0.7rem', color: '#ef4444', background: '#fee2e2', padding: '1px 6px', borderRadius: '4px', fontWeight: 600 }} title={ext.duplicate_warning}>
                                          ⚠️ Possible Duplicate
                                        </span>
                                      );
                                    }
                                } catch(e) {}
                                return null;
                              })()}
                            </p>
                            {doc.link_contract_id && (
                              <p style={{ fontSize: '0.72rem', color: '#059669', display: 'flex', alignItems: 'center', gap: '0.2rem', margin: 0, fontWeight: 500 }}>
                                <span>🔗</span>
                                <span style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={
                                  (() => {
                                    const linked = nonInvoiceDocs.find(d => d.id === doc.link_contract_id);
                                    return linked ? `Auto-Link：${linked.filename}` : "Linked to Archived Contract";
                                  })()
                                }>
                                  {(() => {
                                    const linked = nonInvoiceDocs.find(d => d.id === doc.link_contract_id);
                                    return linked ? `Auto-Match Same Contract：${linked.filename}` : "Linked to Archived Contract";
                                  })()}
                                </span>
                              </p>
                            )}
                          </div>
                        </div>
                      </div>

                      <div style={{textAlign: 'right', flexShrink: 0}}>
                        {(() => {
                          const status = getDocStatus(doc);
                          return (
                            <span className={`doc-type-badge ${status.className}`}>
                              {status.text}
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="card glass">
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
                  <Search size={20} className="upload-icon" />
                  Search Archive History
                </h3>
                
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div>
                    <label style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: '0.3rem', color: 'var(--text-main)' }}>Buyer Name / File Name：</label>
                    <input 
                      type="text" 
                      value={historyFilters.buyer}
                      onChange={(e) => setHistoryFilters(prev => ({ ...prev, buyer: e.target.value }))}
                      placeholder="Fuzzy match buyer name or original file name..."
                      className="form-control"
                      style={{ background: 'rgba(255,255,255,0.4)', color: 'var(--text-main)' }}
                    />
                  </div>
                  
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                    <div>
                      <label style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: '0.3rem', color: 'var(--text-main)' }}>Document Type：</label>
                      <select 
                        value={historyFilters.doc_type}
                        onChange={(e) => setHistoryFilters(prev => ({ ...prev, doc_type: e.target.value }))}
                        className="form-control"
                        style={{ background: 'rgba(255,255,255,0.4)', color: 'var(--text-main)', padding: '0.5rem' }}
                      >
                        <option value="All">All</option>
                        <option value="Contract">Sales Contract</option>
                        <option value="Receiving Note">Receiving Note</option>
                        <option value="Invoice">Invoice</option>
                        <option value="Payment Received">Payment Receipt Voucher</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: '0.3rem', color: 'var(--text-main)' }}>Signing/Invoice Date Range：</label>
                      <input 
                        type="text"
                        placeholder="Start Date YYYYMMDD"
                        value={historyFilters.date_start}
                        onChange={(e) => setHistoryFilters(prev => ({ ...prev, date_start: e.target.value }))}
                        className="form-control"
                        style={{ background: 'rgba(255,255,255,0.4)', color: 'var(--text-main)' }}
                      />
                    </div>
                  </div>
                  
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem', alignItems: 'flex-end' }}>
                    <div>
                      <input 
                        type="text"
                        placeholder="End Date YYYYMMDD"
                        value={historyFilters.date_end}
                        onChange={(e) => setHistoryFilters(prev => ({ ...prev, date_end: e.target.value }))}
                        className="form-control"
                        style={{ background: 'rgba(255,255,255,0.4)', color: 'var(--text-main)' }}
                      />
                    </div>
                    <button 
                      onClick={() => fetchArchivedDocuments(true)}
                      className="btn btn-primary"
                      style={{ width: '100%', justifyContent: 'center', height: '38px', borderRadius: '8px' }}
                    >
                      <Search size={16} /> Search & Filter
                    </button>
                  </div>
                </div>
              </div>

              <div className="card glass">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                  <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <FileStack size={20} className="upload-icon" />
                    Archived Historical Documents ({archivedDocs.length})
                  </h3>
                  <button onClick={() => fetchArchivedDocuments(true)} style={{background: 'none', border: 'none', cursor: 'pointer', color: 'var(--primary)'}} title="Refresh List" disabled={isHistoryRefreshing}>
                    <RefreshCw size={16} className={isHistoryRefreshing ? 'spin-animation' : ''} />
                  </button>
                </div>
                
                <div className={`doc-list ${isHistoryRefreshing ? 'doc-list-loading' : ''}`} style={{ maxHeight: '420px', overflowY: 'auto' }}>
                  {archivedDocs.length === 0 && <p style={{color: 'var(--text-muted)', textAlign: 'center'}}>No matching archived historical documents</p>}
                  {archivedDocs.map(doc => (
                    <div 
                      key={doc.id} 
                      className={`doc-item ${selectedDoc?.id === doc.id ? 'active' : ''}`}
                      onClick={() => setSelectedDoc(doc)}
                    >
                      <div className="doc-info">
                        {doc.file_type.includes('pdf') ? <FileText size={20} color="var(--primary)" /> : <FileImage size={20} color="var(--primary)" />}
                        <div>
                          <h4 style={{fontSize: '0.9rem', marginBottom: '0.2rem'}}>{doc.filename}</h4>
                          <p style={{fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0}}>
                            Archived on: {new Date(doc.upload_time).toLocaleString()}
                          </p>
                        </div>
                      </div>
                      <div style={{textAlign: 'right', flexShrink: 0}}>
                        {(() => {
                          const status = getDocStatus(doc);
                          return (
                            <span className={`doc-type-badge ${status.className}`}>
                              {status.text}
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Column: Details */}
        <div className="card glass details-panel" style={{ minHeight: '500px' }}>
          {selectedDoc ? (
            <>
              {(() => {
                try {
                  const ext = JSON.parse(selectedDoc.extracted_data || '{}');
                  if (ext.duplicate_warning) {
                    return (
                      <div style={{ background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', padding: '1rem', borderRadius: '12px', marginBottom: '1.5rem', color: '#b91c1c', fontSize: '0.88rem', fontWeight: 600 }}>
                        ⚠️ Duplicate Check Alert：{ext.duplicate_warning}
                      </div>
                    );
                  }
                } catch(e) {}
                return null;
              })()}
              <div className="detail-section">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <h3 style={{ margin: 0 }}><FileText size={20} /> Basic Information</h3>
                  {selectedDoc.status === 'processed' && !selectedDoc.is_archived && (
                    <button 
                      onClick={() => handleOpenArchiveModal(selectedDoc)}
                      className="btn btn-primary"
                      style={{ padding: '0.4rem 1rem', borderRadius: '6px', fontSize: '0.85rem' }}
                    >
                      <CheckCircle size={14} /> Confirm Archive
                    </button>
                  )}
                  {selectedDoc.is_archived && (
                    <span style={{ fontSize: '0.85rem', color: '#0284c7', display: 'inline-flex', alignItems: 'center', gap: '0.2rem', fontWeight: 600 }}>
                      <CheckCircle size={16} /> Archived to Ledger
                    </span>
                  )}
                </div>
                <p><strong>File Name：</strong> {selectedDoc.filename}</p>
                <p>
                  <strong>Type / Archive Status：</strong> 
                  {(() => {
                    const status = getDocStatus(selectedDoc);
                    return (
                      <span className={`doc-type-badge ${status.className}`} style={{ marginLeft: '0.3rem' }}>
                        {status.text}
                      </span>
                    );
                  })()}
                </p>
                <p><strong>Status：</strong> {
                  selectedDoc.status === 'pending' 
                    ? '⏳ Running Local Offline OCR Parsing...' 
                    : (selectedDoc.is_archived 
                        ? (contractTypes.includes(selectedDoc.document_type)
                            ? '✅ Archived to the local ledger.xlsx and moved to the archive folder' 
                            : '✅ Moved into the corresponding contract subfolder in the archive directory')
                        : '✅ Parsing Complete (Awaiting Archive)')
                }</p>
                {selectedDoc.link_contract_id && (
                  <p>
                    <strong>Auto-Link Contract：</strong>
                    <span style={{ color: '#059669', fontWeight: 600, marginLeft: '0.3rem' }}>
                      {(() => {
                        const linked = documents.find(d => d.id === selectedDoc.link_contract_id);
                        return linked ? linked.filename : "Linked Archived Contract";
                      })()}
                    </span>
                  </p>
                )}
                {(selectedDoc.document_type === 'Delivery Note' || selectedDoc.document_type === 'Receiving Note') && selectedDoc.status === 'processed' && (
                  <div style={{ background: 'rgba(22, 101, 52, 0.05)', padding: '0.8rem 1.2rem', borderRadius: '8px', border: '1px solid rgba(22, 101, 52, 0.15)', marginTop: '0.8rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>Receipt Confirmation Status：</span>
                      {(() => {
                        let extracted = {};
                        try { extracted = JSON.parse(selectedDoc.extracted_data || '{}'); } catch(e) {}
                        const isReceived = extracted['Receipt Status'] === 'Received';
                        return (
                          <span className={`doc-type-badge ${isReceived ? 'doc-type-archived-received' : 'doc-type-archived-not-received'}`} style={{ marginLeft: '0.4rem' }}>
                            {isReceived ? '✓ Signed to Confirm Receipt' : '✗ No signature confirmation (not received)'}
                          </span>
                        );
                      })()}
                    </div>
                    <button
                      onClick={() => handleToggleReceipt(selectedDoc.id)}
                      className="btn"
                      style={{ 
                        background: 'var(--primary)', 
                        color: 'white', 
                        border: 'none', 
                        padding: '0.3rem 0.8rem', 
                        borderRadius: '4px', 
                        fontSize: '0.8rem', 
                        cursor: 'pointer',
                        fontWeight: 500
                      }}
                    >
                      {(() => {
                        let extracted = {};
                        try { extracted = JSON.parse(selectedDoc.extracted_data || '{}'); } catch(e) {}
                        return extracted['Receipt Status'] === 'Received' ? 'Mark as Not Received' : 'Manually Confirm Receipt';
                      })()}
                    </button>
                  </div>
                )}
              </div>



              {selectedDoc.status === 'processed' && (
                <>
                  <div className="detail-section animate-fade-in">
                    <h3><Search size={20} /> Parsing Result Summary</h3>
                    <p style={{lineHeight: 1.6}}>{selectedDoc.summary}</p>
                  </div>

                  <div className="detail-section animate-fade-in">
                    <h3><FileStack size={20} /> Smart Data Extraction (fully local)</h3>
                    {renderExtractedData(selectedDoc.extracted_data)}
                  </div>
                </>
              )}
            </>
          ) : (
            <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
              <Search size={48} style={{ opacity: 0.5, marginBottom: '1rem' }} />
              <p>Please select a document on the left to view details</p>
              <p style={{fontSize: '0.8rem', opacity: 0.7, marginTop: '0.5rem'}}>Tip: right-click a list item to open the menu</p>
            </div>
          )}
        </div>
      </main>

                </div>
        )}


        {mainTab === 'invoice-archive' && (
          <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Header info & Path Config card */}
            <div className="card glass" style={{ padding: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Invoice Archive Root Folder</span>
                <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--primary)', fontFamily: 'Consolas, monospace' }}>
                  {invoiceArchiveDir || 'Archive folder not configured'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button className="btn btn-secondary" style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }} onClick={handleChooseInvoiceDir}>
                  <FolderOpen size={14} /> Select Folder
                </button>
                <button className="btn btn-secondary" style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }} onClick={handleOpenInvoiceFolder}>
                  <FolderOpen size={14} /> Open Folder
                </button>
                <button className="btn btn-secondary" style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }} onClick={fetchInvoiceSubdirs}>
                  <RefreshCw size={14} /> Refresh
                </button>
              </div>
            </div>

            {/* Summary Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
              <div className="card glass" style={{ padding: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div style={{ background: 'rgba(79, 70, 229, 0.1)', padding: '0.7rem', borderRadius: '10px', color: 'var(--primary)', display: 'flex', alignItems: 'center' }}>
                  <FileStack size={20} />
                </div>
                <div>
                  <h4 style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Archived Invoices</h4>
                  <p style={{ margin: '0.1rem 0 0 0', fontSize: '1.3rem', fontWeight: 700 }}>
                    {archivedInvoicesCount}  file(s)
                  </p>
                </div>
              </div>
              <div className="card glass" style={{ padding: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div style={{ background: 'rgba(14, 165, 233, 0.1)', padding: '0.7rem', borderRadius: '10px', color: 'var(--secondary)', display: 'flex', alignItems: 'center' }}>
                  <CheckCircle size={20} />
                </div>
                <div>
                  <h4 style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Invoices Pending Archive</h4>
                  <p style={{ margin: '0.1rem 0 0 0', fontSize: '1.3rem', fontWeight: 700 }}>
                    {documents.filter(d => d.source === 'invoice_archive' && !d.is_archived).length}  file(s)
                  </p>
                </div>
              </div>
              <div className="card glass" style={{ padding: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div style={{ background: 'rgba(16, 185, 129, 0.1)', padding: '0.7rem', borderRadius: '10px', color: '#10b981', display: 'flex', alignItems: 'center' }}>
                  <FileText size={20} />
                </div>
                <div>
                  <h4 style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Ready to Archive</h4>
                  <p style={{ margin: '0.1rem 0 0 0', fontSize: '1.3rem', fontWeight: 700 }}>
                    {documents.filter(d => d.source === 'invoice_archive' && !d.is_archived && d.status === 'processed').length}  file(s)
                  </p>
                </div>
              </div>
            </div>

            {/* Split Layout */}
            <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: '1.2rem', alignItems: 'start' }}>
              
              {/* Column 1: Config, upload, actions and console */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
                
                {/* target directory choosing & input */}
                <div className="card glass" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                  <h3 style={{ margin: 0, fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--primary)' }}>
                    <FolderOpen size={16} /> 1. Target Personal Archive Folder
                  </h3>
                  
                  <div>
                    <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.3rem', display: 'block' }}>Select Existing Folder</label>
                    <select 
                      value={selectedSubdir} 
                      onChange={(e) => {
                        setSelectedSubdir(e.target.value);
                        setCustomSubdir('');
                      }}
                      className="form-control"
                      style={{ fontSize: '0.82rem', padding: '0.4rem' }}
                    >
                      <option value="">-- Select Existing Personal Folder --</option>
                      {invoiceSubdirs.map(name => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                    </select>
                  </div>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <div style={{ borderBottom: '1px solid var(--surface-border)', flex: 1 }}></div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>or</span>
                    <div style={{ borderBottom: '1px solid var(--surface-border)', flex: 1 }}></div>
                  </div>
                  
                  <div>
                    <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.3rem', display: 'block' }}>Create Personal Folder</label>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <input 
                        type="text" 
                        placeholder="New Name, e.g., John Smith"
                        value={customSubdir} 
                        onChange={(e) => setCustomSubdir(e.target.value)} 
                        className="form-control"
                        style={{ fontSize: '0.82rem', padding: '0.4rem', flex: 1 }}
                      />
                      <button
                        className="btn btn-primary"
                        style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', whiteSpace: 'nowrap' }}
                        onClick={async () => {
                          const name = customSubdir.trim();
                          if (!name) return;
                          try {
                            const res = await axios.post(`${API_BASE}/settings/invoice-subdirs`, { name });
                            if (res.data.status === 'success') {
                              const cleanName = res.data.name;
                              await fetchInvoiceSubdirs();
                              setSelectedSubdir(cleanName);
                              setCustomSubdir('');
                              addInvoiceLog(`Created and selected personal folder: ${cleanName}`);
                            }
                          } catch (err) {
                            console.error(err);
                            const errMsg = err.response?.data?.detail || err.message;
                            alert(`Failed to create personal folder: ${errMsg}`);
                          }
                        }}
                      >
                        Confirm
                      </button>
                    </div>
                  </div>
                </div>

                {/* upload area */}
                <div className="card glass" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                  <h3 style={{ margin: 0, fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--primary)' }}>
                    <UploadCloud size={16} /> 2. Import Pending Invoices
                  </h3>
                  
                  <input 
                    type="file" 
                    id="invoice-file-input" 
                    multiple 
                    onChange={handleInvoiceUpload} 
                    style={{ display: 'none' }} 
                    accept="image/*,application/pdf"
                  />
                  
                  <div 
                    className="upload-area"
                    style={{ 
                      minHeight: '130px', 
                      display: 'flex', 
                      flexDirection: 'column', 
                      justifyContent: 'center', 
                      alignItems: 'center',
                      border: '2px dashed var(--primary)',
                      borderRadius: '8px',
                      background: 'rgba(79, 70, 229, 0.02)',
                      cursor: 'pointer',
                      transition: 'all 0.3s ease',
                      padding: '1rem'
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleInvoiceDrop}
                    onClick={() => document.getElementById('invoice-file-input').click()}
                  >
                    <UploadCloud size={28} className="upload-icon" style={{ color: 'var(--primary)', marginBottom: '0.4rem' }} />
                    <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>Click to Select or Drag in Invoice Files</span>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>Supports PDF, PNG, JPG formats</span>
                  </div>
                </div>

                {/* Operations & Log terminal */}
                <div className="card glass" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                  <h3 style={{ margin: 0, fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--primary)' }}>
                    <Settings size={16} /> 3. Archive Execution & Log
                  </h3>
                  
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button 
                      className="btn btn-primary" 
                      style={{ flex: 1, padding: '0.5rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}
                      onClick={handleBulkArchiveInvoices}
                      disabled={invoiceSelectedIds.length === 0}
                    >
                      <CheckSquare size={14} /> Batch Archive Invoices ({invoiceSelectedIds.length})
                    </button>
                    <button 
                      className="btn btn-secondary" 
                      style={{ padding: '0.5rem 0.8rem', fontSize: '0.8rem' }}
                      onClick={() => setInvoiceLogs([])}
                    >
                      Clear Log
                    </button>
                  </div>

                  <div 
                    ref={(el) => { if (el) el.scrollTop = el.scrollHeight; }}
                    style={{ 
                      height: '180px', 
                      background: '#090d16', 
                      color: '#06b6d4', 
                      borderRadius: '6px', 
                      padding: '0.6rem', 
                      fontFamily: 'Consolas, monospace', 
                      fontSize: '0.72rem', 
                      overflowY: 'auto', 
                      border: '1px solid #1e293b',
                      lineHeight: '1.4'
                    }}
                  >
                    {invoiceLogs.length === 0 ? (
                      <div style={{ color: '#4b5563' }}>[SYSTEM] Invoice reimbursement workspace is ready. Please upload an invoice and select an archive path。</div>
                    ) : (
                      invoiceLogs.map((log, i) => (
                        <div key={i} style={{ 
                          marginBottom: '2px', 
                          color: log.includes('[ERROR]') || log.includes('[Failed]') ? '#ef4444' : 
                                 log.includes('[Success]') ? '#10b981' : '#06b6d4' 
                        }}>
                          {log}
                        </div>
                      ))
                    )}
                  </div>
                </div>

              </div>

              {/* Workspace Right Pane: Table and Detail Panel stacked */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem', minWidth: 0 }}>
                
                {/* Pending Table Card */}
                <div className="card glass" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 style={{ margin: 0, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <FileText size={18} /> Pending Invoice List
                    </h3>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      Pending Archive: {documents.filter(d => d.source === 'invoice_archive' && !d.is_archived).length}  file(s)
                    </span>
                  </div>

                  <div style={{ overflowX: 'auto', maxHeight: '300px' }}>
                    {documents.filter(d => d.source === 'invoice_archive' && !d.is_archived).length === 0 ? (
                      <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                        No pending invoices. Please upload invoice files on the left。
                      </div>
                    ) : (
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid var(--surface-border)', color: 'var(--text-muted)' }}>
                            <th style={{ padding: '0.5rem 0.3rem', width: '30px' }}>
                              <input 
                                type="checkbox"
                                checked={
                                  documents.filter(d => d.source === 'invoice_archive' && !d.is_archived && d.status === 'processed').length > 0 &&
                                  invoiceSelectedIds.length === documents.filter(d => d.source === 'invoice_archive' && !d.is_archived && d.status === 'processed').length
                                }
                                onChange={(e) => {
                                  const processedDocs = documents.filter(d => d.source === 'invoice_archive' && !d.is_archived && d.status === 'processed');
                                  if (e.target.checked) {
                                    setInvoiceSelectedIds(processedDocs.map(d => d.id));
                                  } else {
                                    setInvoiceSelectedIds([]);
                                  }
                                }}
                              />
                            </th>
                            <th style={{ padding: '0.5rem 0.3rem' }}>File Name</th>
                            <th style={{ padding: '0.5rem 0.3rem' }}>Invoice Date</th>
                            <th style={{ padding: '0.5rem 0.3rem' }}>Invoice Content</th>
                            <th style={{ padding: '0.5rem 0.3rem', textAlign: 'right' }}>Total Amount</th>
                            <th style={{ padding: '0.5rem 0.3rem', textAlign: 'center' }}>Status</th>
                            <th style={{ padding: '0.5rem 0.3rem', textAlign: 'right' }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {documents.filter(d => d.source === 'invoice_archive' && !d.is_archived).map(doc => {
                            let ext = {};
                            try {
                              ext = JSON.parse(doc.extracted_data || '{}');
                            } catch(e) {}
                            
                            const isChecked = invoiceSelectedIds.includes(doc.id);
                            const isSelected = selectedInvoice?.id === doc.id;
                            
                            return (
                              <tr 
                                key={doc.id}
                                className="hover-row"
                                style={{ 
                                  borderBottom: '1px solid rgba(0,0,0,0.03)',
                                  background: isSelected ? 'rgba(79, 70, 229, 0.05)' : 'transparent',
                                  cursor: 'pointer'
                                }}
                                onClick={() => handleSelectInvoice(doc)}
                              >
                                <td style={{ padding: '0.5rem 0.3rem' }} onClick={(e) => e.stopPropagation()}>
                                  <input 
                                    type="checkbox"
                                    checked={isChecked}
                                    disabled={doc.status !== 'processed'}
                                    onChange={() => {
                                      setInvoiceSelectedIds(prev => 
                                        prev.includes(doc.id) ? prev.filter(id => id !== doc.id) : [...prev, doc.id]
                                      );
                                    }}
                                  />
                                </td>
                                <td style={{ padding: '0.5rem 0.3rem', maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={doc.filename}>
                                  {doc.filename}
                                </td>
                                <td style={{ padding: '0.5rem 0.3rem' }}>
                                  {doc.status === 'pending' ? 'Extracting...' : (ext["Signing/Invoice Date"] || <span style={{ color: 'var(--accent)' }}>Not Extracted</span>)}
                                </td>
                                <td style={{ padding: '0.5rem 0.3rem', maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={ext["Invoice Content"] || ext["Product Details"]}>
                                  {doc.status === 'pending' ? 'Extracting...' : (ext["Invoice Content"] || ext["Product Details"] || <span style={{ color: 'var(--accent)' }}>Not Extracted</span>)}
                                </td>
                                <td style={{ padding: '0.5rem 0.3rem', textAlign: 'right', fontWeight: 600 }}>
                                  {doc.status === 'pending' ? '...' : (ext["Total Amount (Tax Included)"] ? `¥${ext["Total Amount (Tax Included)"]}` : <span style={{ color: 'var(--accent)' }}>Not Extracted</span>)}
                                </td>
                                <td style={{ padding: '0.5rem 0.3rem', textAlign: 'center' }}>
                                  {doc.status === 'pending' ? (
                                    <span style={{ color: '#f59e0b', fontSize: '0.72rem' }}>Parsing</span>
                                  ) : doc.status === 'error' ? (
                                    <span style={{ color: '#ef4444', fontSize: '0.72rem' }}>Failed</span>
                                  ) : (
                                    <span style={{ color: '#10b981', fontSize: '0.72rem' }}>Parsed</span>
                                  )}
                                </td>
                                <td style={{ padding: '0.5rem 0.3rem', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                                  <div style={{ display: 'flex', gap: '0.2rem', justifyContent: 'flex-end' }}>
                                    <button 
                                      className="btn btn-primary" 
                                      style={{ padding: '2px 6px', fontSize: '0.7rem' }}
                                      disabled={doc.status !== 'processed'}
                                      onClick={() => handleArchiveInvoice(doc)}
                                    >
                                      Archive
                                    </button>
                                    <button 
                                      className="btn" 
                                      style={{ padding: '2px 6px', fontSize: '0.7rem', background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', border: 'none' }}
                                      onClick={() => handleDeleteDoc(doc.id)}
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>

                {/* Form & Verification Panel */}
                {selectedInvoice && (
                  <div className="card glass" style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                    <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--surface-border)', paddingBottom: '0.4rem' }}>
                        <span style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--primary)' }}>Manual Invoice Review & Preview</span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={selectedInvoice.filename}>{selectedInvoice.filename}</span>
                      </div>
                      
                      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '1.2rem', alignItems: 'start' }}>
                        {/* Image/PDF Preview Pane */}
                        <div 
                          style={{ 
                            border: '1px solid var(--surface-border)', 
                            borderRadius: '6px', 
                            height: '380px', 
                            overflow: 'hidden', 
                            background: '#090d16',
                            position: 'relative',
                            display: 'flex',
                            justifyContent: 'center',
                            alignItems: 'center'
                          }}
                          onMouseDown={selectedInvoice.filename?.toLowerCase().endsWith('.pdf') || selectedInvoice.file_type?.includes('pdf') ? undefined : handleMouseDown}
                          onMouseMove={selectedInvoice.filename?.toLowerCase().endsWith('.pdf') || selectedInvoice.file_type?.includes('pdf') ? undefined : handleMouseMove}
                          onMouseUp={selectedInvoice.filename?.toLowerCase().endsWith('.pdf') || selectedInvoice.file_type?.includes('pdf') ? undefined : handleMouseUp}
                          onMouseLeave={selectedInvoice.filename?.toLowerCase().endsWith('.pdf') || selectedInvoice.file_type?.includes('pdf') ? undefined : handleMouseUp}
                          onWheel={selectedInvoice.filename?.toLowerCase().endsWith('.pdf') || selectedInvoice.file_type?.includes('pdf') ? undefined : handleWheel}
                        >
                          {selectedInvoice.filename?.toLowerCase().endsWith('.pdf') || selectedInvoice.file_type?.includes('pdf') ? (
                            <iframe 
                              src={`/api/documents/${selectedInvoice.id}/file`} 
                              style={{ width: '100%', height: '100%', border: 'none' }} 
                              title="PDF Preview"
                            />
                          ) : (
                            <img 
                              src={`/api/documents/${selectedInvoice.id}/file`} 
                              alt="Invoice Preview" 
                              style={{ 
                                maxWidth: '100%', 
                                maxHeight: '100%', 
                                objectFit: 'contain',
                                transform: `translate(${zoomOffset.x}px, ${zoomOffset.y}px) scale(${zoomScale})`,
                                cursor: zoomScale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'default',
                                transition: isDragging ? 'none' : 'transform 0.1s ease-out',
                                userSelect: 'none',
                                pointerEvents: 'none'
                              }}
                            />
                          )}
                          
                          {/* Floating zoom controls for images */}
                          {!selectedInvoice.filename?.toLowerCase().endsWith('.pdf') && !selectedInvoice.file_type?.includes('pdf') && (
                            <div style={{ position: 'absolute', top: '10px', right: '10px', display: 'flex', gap: '5px', zIndex: 10, background: 'rgba(255,255,255,0.85)', padding: '4px', borderRadius: '6px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                              <button 
                                type="button" 
                                onClick={() => setZoomScale(prev => Math.min(prev + 0.25, 4.0))}
                                style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '4px 8px', fontSize: '14px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0f172a' }}
                                title="Zoom In"
                              >
                                +
                              </button>
                              <button 
                                type="button" 
                                onClick={() => {
                                  const newScale = Math.max(zoomScale - 0.25, 0.5);
                                  if (newScale <= 1) setZoomOffset({ x: 0, y: 0 });
                                  setZoomScale(newScale);
                                }}
                                style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '4px 8px', fontSize: '14px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0f172a' }}
                                title="Zoom Out"
                              >
                                -
                              </button>
                              <button 
                                type="button" 
                                onClick={() => {
                                  setZoomScale(1);
                                  setZoomOffset({ x: 0, y: 0 });
                                }}
                                style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '4px 8px', fontSize: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0f172a' }}
                                title="Reset"
                              >
                                Reset
                              </button>
                            </div>
                          )}
                        </div>
                        
                        {/* Edit fields & actions stacked on the right side of preview */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                            <div>
                              <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '2px' }}>
                                Invoice Date (File Name: Date)
                              </label>
                              <input 
                                type="text" 
                                className="form-control" 
                                style={{ fontSize: '0.78rem', padding: '0.35rem' }} 
                                value={invoiceFormFields["Signing/Invoice Date"] || ''}
                                onChange={(e) => setInvoiceFormFields(prev => ({ ...prev, "Signing/Invoice Date": e.target.value }))}
                              />
                            </div>

                            <div>
                              <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '2px' }}>
                                Invoice Content (File Name: Description)
                              </label>
                              <input 
                                type="text" 
                                className="form-control" 
                                style={{ fontSize: '0.78rem', padding: '0.35rem' }} 
                                value={invoiceFormFields["Invoice Content"] || ''}
                                onChange={(e) => setInvoiceFormFields(prev => ({ ...prev, "Invoice Content": e.target.value }))}
                              />
                            </div>

                            <div>
                              <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '2px' }}>
                                Total Amount (CNY) (File Name: Amount)
                              </label>
                              <input 
                                type="text" 
                                className="form-control" 
                                style={{ fontSize: '0.78rem', padding: '0.35rem' }} 
                                value={invoiceFormFields["Total Amount (Tax Included)"] || ''}
                                onChange={(e) => setInvoiceFormFields(prev => ({ ...prev, "Total Amount (Tax Included)": e.target.value }))}
                              />
                            </div>

                            <div>
                              <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '2px' }}>
                                Invoice Number
                              </label>
                              <input 
                                type="text" 
                                className="form-control" 
                                style={{ fontSize: '0.78rem', padding: '0.35rem' }} 
                                value={invoiceFormFields["Contract/Invoice Number"] || ''}
                                onChange={(e) => setInvoiceFormFields(prev => ({ ...prev, "Contract/Invoice Number": e.target.value }))}
                              />
                            </div>

                            <div style={{ gridColumn: 'span 2' }}>
                              <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '2px' }}>
                                Vendor
                              </label>
                              <input 
                                type="text" 
                                className="form-control" 
                                style={{ fontSize: '0.78rem', padding: '0.35rem' }} 
                                value={invoiceFormFields["Seller/Vendor"] || ''}
                                onChange={(e) => setInvoiceFormFields(prev => ({ ...prev, "Seller/Vendor": e.target.value }))}
                              />
                            </div>

                            <div style={{ gridColumn: 'span 2' }}>
                              <label style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '2px' }}>
                                Buyer
                              </label>
                              <input 
                                type="text" 
                                className="form-control" 
                                style={{ fontSize: '0.78rem', padding: '0.35rem' }} 
                                value={invoiceFormFields["Buyer/Purchaser"] || ''}
                                onChange={(e) => setInvoiceFormFields(prev => ({ ...prev, "Buyer/Purchaser": e.target.value }))}
                              />
                            </div>
                          </div>
                          
                          <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.4rem' }}>
                            <button 
                              className="btn btn-primary" 
                              style={{ flex: 1, padding: '0.5rem', fontSize: '0.8rem' }}
                              disabled={selectedInvoice.status !== 'processed'}
                              onClick={() => handleArchiveInvoice(selectedInvoice)}
                            >
                              Confirm Archive This Document
                            </button>
                            <button 
                              className="btn btn-secondary" 
                              style={{ padding: '0.5rem 1rem', fontSize: '0.8rem' }}
                              onClick={() => setSelectedInvoice(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>

                      </div>
                    </div>
                  </div>
                )}
              </div>

            </div>
          </div>
        )}

        {mainTab === "settings" && (
          <div className="animate-fade-in" style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              <h2 style={{ margin: 0, fontFamily: "Outfit, sans-serif" }}>System Settings</h2>
              <p style={{ color: "var(--text-muted)", fontSize: "0.88rem", margin: 0 }}>Configure the software's file storage folder and custom parsing parameters</p>
            </div>
{/* Directory Setting Bar */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* File Archive Dir */}
              <div className="card glass" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1rem 1.5rem', borderRadius: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', overflow: 'hidden' }}>
                  <FolderOpen size={20} color="var(--primary)" style={{ flexShrink: 0 }} />
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>File Archive & Contract Ledger Folder：</span>
                    <code style={{ fontSize: '0.85rem', background: 'rgba(0,0,0,0.05)', padding: '0.2rem 0.4rem', borderRadius: '4px' }}>
                      {archiveDir || 'Fetching...'}
                    </code>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexShrink: 0 }}>
                  <button 
                    onClick={handleChooseDir}
                    style={{ background: 'var(--primary)', border: 'none', cursor: 'pointer', color: 'white', padding: '0.4rem 0.8rem', borderRadius: '6px', fontSize: '0.85rem', fontWeight: 500 }}
                  >
                    Change Folder
                  </button>
                  <button 
                    onClick={handleOpenFolder}
                    style={{ background: 'transparent', border: '1px solid var(--primary)', cursor: 'pointer', color: 'var(--primary)', padding: '0.4rem 0.8rem', borderRadius: '6px', fontSize: '0.85rem', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                  >
                    <FolderOpen size={14} /> Open Folder
                  </button>
                </div>
              </div>

              {/* Invoice Archive Dir */}
              <div className="card glass" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1rem 1.5rem', borderRadius: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', overflow: 'hidden' }}>
                  <FileText size={20} color="var(--primary)" style={{ flexShrink: 0 }} />
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>Invoice Archive & Invoice Ledger Folder：</span>
                    <code style={{ fontSize: '0.85rem', background: 'rgba(0,0,0,0.05)', padding: '0.2rem 0.4rem', borderRadius: '4px' }}>
                      {invoiceArchiveDir || 'Fetching...'}
                    </code>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexShrink: 0 }}>
                  <button 
                    onClick={handleChooseInvoiceDir}
                    style={{ background: 'var(--primary)', border: 'none', cursor: 'pointer', color: 'white', padding: '0.4rem 0.8rem', borderRadius: '6px', fontSize: '0.85rem', fontWeight: 500 }}
                  >
                    Change Folder
                  </button>
                  <button 
                    onClick={handleOpenInvoiceFolder}
                    style={{ background: 'transparent', border: '1px solid var(--primary)', cursor: 'pointer', color: 'var(--primary)', padding: '0.4rem 0.8rem', borderRadius: '6px', fontSize: '0.85rem', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                  >
                    <FolderOpen size={14} /> Open Folder
                  </button>
                </div>
              </div>
            </div>

      {/* Document Types Manager Panel */}
      {true && (
        <div className="card glass animate-fade-in" style={{ padding: '1.5rem', borderRadius: '12px', marginBottom: '1rem', border: '1px solid rgba(79, 70, 229, 0.2)' }}>
          <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.05rem', color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Settings size={18} /> Document Type & Contract Attribute Management
          </h3>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '1.2rem' }}>
            Customize the file classification types used in the system. Check <strong>“Treat as Contract Type”</strong>  file type will be treated as a contract when archived, and automatically recorded in the local Excel ledger。
          </p>
          
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.8rem', marginBottom: '1.2rem' }}>
            {documentTypes.map(typeName => {
              const isDefault = ['Contract', 'Invoice', 'Delivery Note', 'Payment Receipt Voucher', 'Other'].includes(typeName);
              const isContract = contractTypes.includes(typeName);
              return (
                <div 
                  key={typeName} 
                  style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'space-between', 
                    padding: '0.6rem 0.8rem', 
                    background: 'rgba(255, 255, 255, 0.4)', 
                    borderRadius: '8px', 
                    border: '1px solid rgba(0,0,0,0.06)' 
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontWeight: 500, fontSize: '0.88rem' }}>{typeName}</span>
                    {isDefault && <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', background: 'rgba(0,0,0,0.05)', padding: '1px 4px', borderRadius: '3px' }}>Built-in</span>}
                  </div>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.8rem', cursor: 'pointer', margin: 0 }}>
                      <input 
                        type="checkbox" 
                        checked={isContract} 
                        onChange={() => handleToggleContractType(typeName)}
                        disabled={typeName === 'Contract' || typeName === 'Sales Contract'}
                        style={{ cursor: 'pointer' }}
                      />
                      Treat as Contract Type
                    </label>
                    
                    {!isDefault && (
                      <button 
                        onClick={() => handleRemoveDocumentType(typeName)}
                        style={{ 
                          background: 'none', 
                          border: 'none', 
                          color: '#ef4444', 
                          cursor: 'pointer', 
                          padding: '2px', 
                          display: 'flex', 
                          alignItems: 'center' 
                        }}
                        title="Delete This Type"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          
          <div style={{ display: 'flex', gap: '0.6rem', maxWidth: '420px' }}>
            <input 
              type="text" 
              placeholder="New File Type Name (e.g., Technical Agreement)" 
              value={newTypeName}
              onChange={(e) => setNewTypeName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddDocumentType()}
              className="form-control"
              style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem' }}
            />
            <button 
              onClick={handleAddDocumentType}
              disabled={isSavingTypes || !newTypeName.trim()}
              className="btn btn-primary"
              style={{ padding: '0.4rem 1rem', fontSize: '0.85rem', whiteSpace: 'nowrap' }}
            >
              {isSavingTypes ? 'Saving...' : 'Add Type'}
            </button>
          </div>
        </div>
      )}

                </div>
        )}
      </div>

{/* Custom Context Menu */}
      {contextMenu.visible && (
        <div 
          className="context-menu" 
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()} 
        >
          <div className="context-menu-item" onClick={() => deleteSingle(contextMenu.docId)}>
            <Trash2 size={16} /> Delete This Document
          </div>
          <div className="context-menu-divider"></div>
          <div className="context-menu-item" onClick={handleSelectAll}>
            <CheckSquare size={16} /> Select All / Deselect All
          </div>
          {selectedIds.length > 1 && (
            <div className="context-menu-item danger" onClick={deleteSelected}>
              <Trash2 size={16} /> Batch Delete Selected ({selectedIds.length})
            </div>
          )}
        </div>
      )}

      {/* Archive Confirmation & Edit Modal */}
      {archiveModal.visible && (
        <div className="modal-overlay" onClick={handleArchiveCancel}>
          <div className="modal-content" style={{ maxWidth: '1100px', width: '95%' }} onClick={(e) => e.stopPropagation()}>
            <h2 style={{ marginBottom: '1.5rem', color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <CheckSquare /> Review & Confirm Archive Data
            </h2>
            
            {archiveModal.index !== -1 && archiveModal.queue && archiveModal.queue.length > 1 && (
              <div style={{ background: 'rgba(79, 70, 229, 0.08)', padding: '0.6rem 1rem', borderRadius: '8px', marginBottom: '1.2rem', fontSize: '0.9rem', color: 'var(--primary)', fontWeight: 600 }}>
                Batch archiving progress:  {archiveModal.index + 1}  of  {archiveModal.queue.length}  document(s)
              </div>
            )}
            
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
              The information below was extracted by local OCR. You can review and correct it before it is written to the local Excel ledger：
            </p>
            
            {duplicateWarning && (
              <div style={{ 
                background: '#fee2e2', 
                border: '1px solid #fca5a5', 
                padding: '0.8rem 1.2rem', 
                borderRadius: '8px', 
                marginBottom: '1.2rem', 
                fontSize: '0.9rem', 
                color: '#b91c1c', 
                fontWeight: 600, 
                display: 'flex', 
                alignItems: 'center', 
                gap: '0.5rem' 
              }}>
                ⚠️ {duplicateWarning}
              </div>
            )}

            
            <div className="modal-split-layout" style={{ display: 'flex', gap: '2rem', maxHeight: 'calc(80vh - 12rem)', minHeight: '480px', overflow: 'hidden', marginBottom: '1.5rem' }}>
              {/* Left Column: Preview */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'rgba(0,0,0,0.02)', borderRadius: '8px', padding: '1rem', border: '1px solid var(--surface-border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <h4 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-main)', fontSize: '0.9rem', fontWeight: 600 }}>
                    Original File Preview ({archiveModal.doc?.filename})
                  </h4>
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    {isCropOcrMode && (
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginRight: '0.8rem', background: 'rgba(79, 70, 229, 0.05)', padding: '2px 8px', borderRadius: '4px', border: '1px solid rgba(79, 70, 229, 0.1)' }}>
                        💡 Hold Shift and drag to pan, use scroll wheel to zoom
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsCropOcrMode(!isCropOcrMode);
                        setCropBox(null);
                        setShowFieldsMenu(null);
                        // Reset zoom/pan when toggling Crop OCR mode so it starts centered
                        setZoomScale(1);
                        setZoomOffset({ x: 0, y: 0 });
                      }}
                      className={`btn ${isCropOcrMode ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ padding: '0.3rem 0.8rem', fontSize: '0.8rem', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                    >
                      {isCropOcrMode ? '✓ Region Selection Mode' : '🔍 Region Selection Recognition'}
                    </button>
                  </div>
                </div>
                <div 
                  style={{ 
                    flex: 1, 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    overflow: 'hidden', 
                    background: '#fff', 
                    borderRadius: '4px', 
                    border: '1px solid #e2e8f0',
                    position: 'relative'
                  }}
                  onMouseDown={isCropOcrMode ? undefined : handleMouseDown}
                  onMouseMove={isCropOcrMode ? undefined : handleMouseMove}
                  onMouseUp={isCropOcrMode ? undefined : handleMouseUp}
                  onMouseLeave={isCropOcrMode ? undefined : handleMouseUp}
                  onWheel={isCropOcrMode ? undefined : handleWheel}
                >
                  {isCropOcrMode ? (
                    archiveModal.doc && (
                      <div 
                        style={{ 
                          position: 'relative', 
                          display: 'inline-block', 
                          maxWidth: '100%', 
                          maxHeight: '100%',
                          aspectRatio: cropImageAspectRatio || 'auto',
                          transform: `translate(${zoomOffset.x}px, ${zoomOffset.y}px) scale(${zoomScale})`,
                          transition: isDragging ? 'none' : 'transform 0.1s ease-out',
                          transformOrigin: 'center center'
                        }}
                        onMouseDown={handleCropMouseDown}
                        onMouseMove={handleCropMouseMove}
                        onMouseUp={handleCropMouseUp}
                        onMouseLeave={handleCropMouseUp}
                        onWheel={handleWheel}
                      >
                        <img 
                          ref={imgRef}
                          src={`/api/documents/${archiveModal.doc.id}/page-image?t=${Date.now()}`} 
                          alt="Crop OCR source" 
                          style={{ 
                            maxWidth: '100%', 
                            maxHeight: '100%', 
                            display: 'block',
                            pointerEvents: 'none',
                            userSelect: 'none',
                            cursor: 'crosshair'
                          }} 
                          draggable="false"
                          onLoad={(e) => {
                            setCropImageAspectRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight);
                          }}
                        />
                        {cropBox && (
                          <div 
                            className="crop-overlay-box"
                            style={{
                              position: 'absolute',
                              border: '2px dashed var(--primary)',
                              background: 'rgba(79, 70, 229, 0.15)',
                              left: `${cropBox.x * 100}%`,
                              top: `${cropBox.y * 100}%`,
                              width: `${cropBox.w * 100}%`,
                              height: `${cropBox.h * 100}%`,
                              pointerEvents: 'none',
                              boxSizing: 'border-box'
                            }}
                          />
                        )}
                      </div>
                    )
                  ) : (
                    archiveModal.doc && (archiveModal.doc.file_type?.includes('pdf') || archiveModal.doc.filename?.toLowerCase().endsWith('.pdf')) ? (
                      <iframe 
                        src={`/api/documents/${archiveModal.doc.id}/file`} 
                        style={{ width: '100%', height: '100%', minHeight: '400px', border: 'none' }} 
                        title="PDF Preview"
                      />
                    ) : (
                      archiveModal.doc && (
                        <img 
                          src={`/api/documents/${archiveModal.doc.id}/file`} 
                          alt="Original preview" 
                          style={{ 
                            maxWidth: '100%', 
                            maxHeight: '100%', 
                            objectFit: 'contain',
                            transform: `translate(${zoomOffset.x}px, ${zoomOffset.y}px) scale(${zoomScale})`,
                            cursor: zoomScale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'default',
                            transition: isDragging ? 'none' : 'transform 0.1s ease-out',
                            userSelect: 'none',
                            pointerEvents: 'none'
                          }} 
                        />
                      )
                    )
                  )}

                  {/* Floating zoom controls for images & crop mode */}
                  {archiveModal.doc && (!archiveModal.doc.file_type?.includes('pdf') && !archiveModal.doc.filename?.toLowerCase().endsWith('.pdf') || isCropOcrMode) && (
                    <div style={{ position: 'absolute', top: '10px', right: '10px', display: 'flex', gap: '5px', zIndex: 10, background: 'rgba(255,255,255,0.85)', padding: '4px', borderRadius: '6px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                      <button 
                        type="button" 
                        onClick={() => setZoomScale(prev => Math.min(prev + 0.25, 4.0))}
                        style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '4px 8px', fontSize: '14px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0f172a' }}
                        title="Zoom In"
                      >
                        +
                      </button>
                      <button 
                        type="button" 
                        onClick={() => {
                          setZoomScale(prev => {
                            const next = Math.max(prev - 0.25, 0.5);
                            if (next <= 1) {
                              setZoomOffset({ x: 0, y: 0 });
                            }
                            return next;
                          });
                        }}
                        style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '4px 8px', fontSize: '14px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0f172a' }}
                        title="Zoom Out"
                      >
                        -
                      </button>
                      <button 
                        type="button" 
                        onClick={() => {
                          setZoomScale(1);
                          setZoomOffset({ x: 0, y: 0 });
                        }}
                        style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '4px 8px', fontSize: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0f172a' }}
                        title="Reset"
                      >
                        Reset
                      </button>
                    </div>
                  )}
                </div>
              </div>
              
              {/* Right Column: Fields (Scrollable) */}
              <div style={{ flex: 1, overflowY: 'auto', paddingRight: '0.5rem', maxHeight: '100%' }}>
                <div className="form-group">
                  <label>Document Type</label>
                  <select 
                    className="form-control" 
                    value={archiveModal.fields.document_type}
                    onChange={(e) => handleArchiveFieldChange('document_type', e.target.value)}
                  >
                    {documentTypes.map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                {!contractTypes.includes(archiveModal.fields.document_type) && (
                  <div className="form-group" style={{ background: 'rgba(79, 70, 229, 0.04)', padding: '1rem', borderRadius: '8px', border: '1px solid rgba(79, 70, 229, 0.15)', marginBottom: '1.2rem' }}>
                    <label style={{ fontWeight: 600, color: 'var(--primary)', marginBottom: '0.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>Link Archived Contract (once linked, this document will move into the selected contract's archive folder)</span>
                      <button 
                        type="button" 
                        onClick={fetchCandidateContracts} 
                        style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.2rem', padding: 0 }}
                        title="Refetch Archived Contracts"
                      >
                        <RefreshCw size={14} /> Refresh
                      </button>
                    </label>
                    {candidateContracts.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <select
                          className="form-control"
                          value={selectedContractId || ''}
                          onChange={(e) => setSelectedContractId(e.target.value ? parseInt(e.target.value) : null)}
                          style={{ width: '100%', padding: '0.4rem' }}
                        >
                          <option value="">-- Do not link to any contract (archive as a standalone document) --</option>
                          {candidateContracts.map(c => {
                            const isRec = c.id === candidateContracts[0]?.id && c.buyer_match && c.date_diff_days !== null && c.date_diff_days <= 30;
                            const matchLabels = [];
                            if (c.buyer_match) matchLabels.push("Name Matched");
                            if (c.amount_match) matchLabels.push("Amount Matched");
                            if (c.product_match) matchLabels.push("Product Name & Quantity Matched");
                            const matchStr = matchLabels.length > 0 ? ` [${matchLabels.join(" | ")}]` : "";

                            return (
                              <option key={c.id} value={c.id}>
                                {isRec ? '★ [Recommended] ' : ''}
                                {c.date} | {c.buyer} | Amount: ¥{c.amount} (Day Difference: {c.date_diff_days !== null ? `${c.date_diff_days} day(s)` : 'Unknown'}){matchStr}
                              </option>
                            );
                          })}
                        </select>
                        {selectedContractId && (
                          <p style={{ fontSize: '0.8rem', color: '#059669', margin: '0.2rem 0 0 0', display: 'flex', alignItems: 'center', gap: '0.2rem', fontWeight: 500 }}>
                            <span>✓ Linked：</span>
                            <span>{candidateContracts.find(c => c.id === selectedContractId)?.filename}</span>
                          </p>
                        )}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0 }}>
                          There are currently no archived contracts in the system; this document will be archived as a standalone document。
                        </p>
                        <button 
                          type="button" 
                          onClick={fetchCandidateContracts} 
                          style={{ background: 'none', border: '1px solid var(--primary)', borderRadius: '4px', color: 'var(--primary)', cursor: 'pointer', padding: '2px 8px', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.2rem' }}
                        >
                          <RefreshCw size={10} /> Refresh
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {(archiveModal.fields.document_type === 'Delivery Note' || archiveModal.fields.document_type === 'Receiving Note') && (
                  <div className="form-group" style={{ background: 'rgba(22, 101, 52, 0.04)', padding: '1rem', borderRadius: '8px', border: '1px solid rgba(22, 101, 52, 0.15)', marginBottom: '1.2rem' }}>
                    <label style={{ fontWeight: 600, color: 'var(--primary)', marginBottom: '0.5rem', display: 'block' }}>
                      Receipt Confirmation Status (please manually confirm whether there is a handwritten signature on the receiving note)
                    </label>
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.4rem' }}>
                      <button
                        type="button"
                        onClick={() => handleArchiveFieldChange('Receipt Status', 'Received')}
                        className={`btn ${archiveModal.fields['Receipt Status'] === 'Received' ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ padding: '0.4rem 1rem', fontSize: '0.82rem', borderRadius: '20px' }}
                      >
                        ✓ Signed to Confirm Receipt
                      </button>
                      <button
                        type="button"
                        onClick={() => handleArchiveFieldChange('Receipt Status', 'Not Received')}
                        className={`btn ${archiveModal.fields['Receipt Status'] === 'Not Received' || !archiveModal.fields['Receipt Status'] ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ padding: '0.4rem 1rem', fontSize: '0.82rem', borderRadius: '20px' }}
                      >
                        ✗ No signature confirmation (not received)
                      </button>
                    </div>
                  </div>
                )}


                {contractTypes.includes(archiveModal.fields.document_type) && (
                  <div className="form-group">
                    <label>Seal Status (manually confirm，"Both Parties Sealed"and"Contract in effect" — multiple selection allowed)</label>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.4rem' }}>
                      {['Not Sealed', 'Single-Party Sealed', 'Both Parties Sealed', 'Contract in effect', 'Unable to Confirm'].map((status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() => handleToggleSealStatus(status)}
                          className={`btn ${isStatusSelected(status) ? 'btn-primary' : 'btn-secondary'}`}
                          style={{ padding: '0.4rem 0.8rem', fontSize: '0.82rem', borderRadius: '20px' }}
                        >
                          {status}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="form-group">
                  <label>Contract/Invoice Number</label>
                  <input 
                    type="text" 
                    className="form-control"
                    value={archiveModal.fields['Contract/Invoice Number']}
                    onChange={(e) => handleArchiveFieldChange('Contract/Invoice Number', e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label>Seller / Vendor</label>
                  <input 
                    type="text" 
                    className="form-control"
                    value={archiveModal.fields['Seller/Vendor']}
                    onChange={(e) => handleArchiveFieldChange('Seller/Vendor', e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label>Buyer / Purchaser</label>
                  <input 
                    type="text" 
                    className="form-control"
                    value={archiveModal.fields['Buyer/Purchaser']}
                    onChange={(e) => handleArchiveFieldChange('Buyer/Purchaser', e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label>Signing / Invoice Date</label>
                  <input 
                    type="text" 
                    className="form-control"
                    value={archiveModal.fields['Signing/Invoice Date']}
                    onChange={(e) => handleArchiveFieldChange('Signing/Invoice Date', e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label>Total Amount (Numeric)</label>
                  <input 
                    type="text" 
                    className="form-control"
                    value={archiveModal.fields['Total Amount (Tax Included)']}
                    onChange={(e) => handleArchiveFieldChange('Total Amount (Tax Included)', e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label>Product Details</label>
                  <textarea 
                    className="form-control"
                    rows="3"
                    value={archiveModal.fields['Product Details']}
                    onChange={(e) => handleArchiveFieldChange('Product Details', e.target.value)}
                    style={{ resize: 'vertical' }}
                  />
                </div>

                <div className="form-group">
                  <label>Notes</label>
                  <input 
                    type="text" 
                    className="form-control"
                    value={archiveModal.fields['Notes']}
                    onChange={(e) => handleArchiveFieldChange('Notes', e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label>Parsing Result Summary</label>
                  <textarea 
                    className="form-control"
                    rows="2"
                    value={archiveModal.fields.summary}
                    onChange={(e) => handleArchiveFieldChange('summary', e.target.value)}
                    style={{ resize: 'vertical' }}
                  />
                </div>
              </div>
            </div>

            <div className="modal-actions">
              {archiveModal.index !== -1 && archiveModal.queue && archiveModal.queue.length > 1 && (
                <button 
                  className="btn btn-secondary" 
                  onClick={handleArchiveSkip}
                  style={{ marginRight: 'auto', color: 'var(--accent)', borderColor: 'var(--accent)' }}
                >
                  Skip This Document
                </button>
              )}
              <button 
                className="btn btn-secondary" 
                onClick={handleArchiveCancel}
              >
                Cancel
              </button>
              <button 
                className="btn btn-primary" 
                onClick={handleArchiveSubmit}
              >
                <CheckCircle size={16} /> 
                {archiveModal.index !== -1 && archiveModal.queue && archiveModal.index < archiveModal.queue.length - 1 
                  ? 'Confirm Archive, Review Next' 
                  : 'Confirm & Write to Local Ledger'}
              </button>
            </div>
          </div>
        </div>
      )}
      {showFieldsMenu && (
        <div 
          className="crop-floating-menu"
          style={{
            position: 'fixed',
            left: `${showFieldsMenu.x}px`,
            top: `${showFieldsMenu.y}px`,
            zIndex: 9999,
            background: 'var(--surface)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            border: '1px solid var(--surface-border)',
            borderRadius: '8px',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.15)',
            padding: '0.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
            minWidth: '180px'
          }}
        >
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', padding: '0.2rem 0.5rem', borderBottom: '1px solid var(--surface-border)', marginBottom: '0.2rem', fontWeight: 600 }}>
            {isCropOcrLoading ? 'Recognizing...' : 'Select Field to Fill from OCR Result：'}
          </div>
          {[
            { label: 'Contract/Invoice Number', key: 'Contract/Invoice Number' },
            { label: 'Seller/Vendor', key: 'Seller/Vendor' },
            { label: 'Buyer/Purchaser', key: 'Buyer/Purchaser' },
            { label: 'Signing/Invoice Date', key: 'Signing/Invoice Date' },
            { label: 'Total Amount (Tax Included)', key: 'Total Amount (Tax Included)' },
            { label: 'Product Details', key: 'Product Details' },
            { label: 'Notes', key: 'Notes' },
            { label: 'Parsing Result Summary', key: 'summary' }
          ].map(field => (
            <button
              key={field.key}
              type="button"
              disabled={isCropOcrLoading}
              onClick={() => handleCropOcrSubmit(field.key)}
              className="crop-menu-item"
              style={{
                background: 'none',
                border: 'none',
                textAlign: 'left',
                padding: '0.4rem 0.6rem',
                fontSize: '0.82rem',
                cursor: 'pointer',
                borderRadius: '4px',
                color: 'var(--text-main)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                transition: 'background 0.2s'
              }}
            >
              <span>{field.label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setCropBox(null);
              setShowFieldsMenu(null);
            }}
            style={{
              background: 'none',
              border: 'none',
              textAlign: 'center',
              padding: '0.4rem 0.6rem',
              fontSize: '0.82rem',
              cursor: 'pointer',
              borderRadius: '4px',
              color: 'var(--accent)',
              marginTop: '0.2rem',
              borderTop: '1px solid var(--surface-border)',
              fontWeight: 500
            }}
          >
            Clear Selection
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
