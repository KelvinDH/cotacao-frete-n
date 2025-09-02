
import React, { useState, useEffect } from 'react';
import { FreightMap, User, UploadFile } from '@/components/ApiDatabase';
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Truck, MapPin, Calendar, Weight, Package, Clock, CheckCircle, AlertTriangle, Phone, User as UserIcon, Route, Loader2, Camera, FileText, Upload, Eye, X, Plus, Check, XCircle, Map } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import RouteMapComponent from '../components/RouteMapComponent';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import OfflineManager from '../components/OfflineManager';

// Helper function for ISO time with Brazil timezone consideration.
const getBrazilIsoNow = () => {
  return new Date().toISOString();
};

// Função "tradutora" para extrair as paradas de qualquer formato de routeData.
const extractAllStops = (routeData) => {
  if (!routeData) return [];

  if (routeData.fractionalRoutes && routeData.fractionalRoutes.length > 0) {
    return routeData.fractionalRoutes;
  }

  let stops = [];
  if (routeData.waypoints && Array.isArray(routeData.waypoints)) {
    stops = routeData.waypoints.map(waypoint => {
      const name = waypoint.name || '';
      const cleanName = name.replace(/^(Parada \d+: )/, '');
      const [city, state] = cleanName.split('/');
      return {
        destination: {
          city: city ? city.trim() : 'N/A',
          state: state ? state.trim() : 'N/A'
        }
      };
    });
  }
  if (routeData.destination && routeData.destination.name) {
    const destName = routeData.destination.name || '';
    const cleanDestName = destName.replace('Destino: ', '');
    const [city, state] = cleanDestName.split('/');
    if (city && !stops.some(s => s.destination.city === city.trim())) {
      stops.push({
        destination: { city: city.trim(), state: state?.trim() || 'N/A' }
      });
    }
  }
  return stops;
};

// COMPONENTE CORRIGIDO: RouteStopsDisplay - lógica de avanço após falha
const RouteStopsDisplay = ({ freight, currentUser, deliveredStops, failedStops, handleUpdateStatus, loadingMapId, setLoadingMapId, handleInitialStatusUpdate, loadFreights }) => {
  const allStops = extractAllStops(freight.routeData);

  if (!allStops || allStops.length === 0) {
    return (
      <div className="text-sm text-gray-500 text-center py-4">
        Nenhum detalhe de rota disponível para o progresso de entrega.
      </div>
    );
  }

  const currentStatus = freight.trackingStatus || 'waiting';
  let localButtonText = '';
  let localButtonAction = null;
  let localIsFinished = false;

  const cleanedDeliveredCities = (deliveredStops || []).map(ds => {
    if (typeof ds === 'string') {
      const parts = ds.split(':');
      if (parts.length > 1) return parts[1].split('/')[0].trim();
      return ds.split('/')[0].trim();
    }
    return '';
  }).filter(s => s !== '');

  const cleanedFailedCities = (failedStops || []).map(fs => {
    if (typeof fs === 'string') {
      const parts = fs.split(':');
      if (parts.length > 1) return parts[1].split('/')[0].trim();
      return fs.split('/')[0].trim();
    }
    return '';
  }).filter(s => s !== '');

  const allResolvedCities = [...new Set([...cleanedDeliveredCities, ...cleanedFailedCities])];

  if (currentStatus === 'in_transit') {
    const allStopsCities = allStops.map(stopObj => stopObj.destination.city.trim());

    const allStopsResolved = allStopsCities.every(city => allResolvedCities.includes(city));

    if (!allStopsResolved) {
      const nextStopToDeliver = allStops.find(stopObj => {
        const stopCity = stopObj.destination.city.trim();
        return !allResolvedCities.includes(stopCity);
      });

      if (nextStopToDeliver) {
        const remainingStops = allStopsCities.filter(city => !allResolvedCities.includes(city)).length;
        localButtonText = remainingStops === 1 ? 'Finalizar Última Entrega' : `Concluir Entrega em ${nextStopToDeliver.destination.city}`;
        localButtonAction = () => handleUpdateStatus(freight, nextStopToDeliver.destination);
      } else {
        localButtonText = 'Erro: Nenhuma parada pendente encontrada'; // Should not happen if allStopsResolved is false
        localIsFinished = true;
      }
    } else {
      localButtonText = 'Todas as Paradas Concluídas';
      localButtonAction = async () => {
        setLoadingMapId(freight.id);
        await handleInitialStatusUpdate(freight, 'delivered'); // This will call handleUpdateTracking with 'delivered' status
      };
    }
  } else if (currentStatus === 'loading') {
    const firstStop = allStops[0]?.destination;
    localButtonText = `Iniciar Viagem para ${firstStop?.city || 'o primeiro destino'}`;
    localButtonAction = () => handleInitialStatusUpdate(freight, 'in_transit');
  } else if (currentStatus === 'waiting') {
    localButtonText = 'Iniciar Carregamento';
    localButtonAction = () => handleInitialStatusUpdate(freight, 'loading');
  } else if (currentStatus === 'delivered') {
    localButtonText = 'Frete Finalizado';
    localIsFinished = true;
  }

  return (
    <div className="space-y-4">
      <h4 className="font-semibold text-gray-800 text-sm">Roteiro Detalhado:</h4>
      <div className="space-y-3">
        {allStops.map((stopObj, index) => {
          const stopCity = stopObj.destination.city.trim();

          const isDelivered = cleanedDeliveredCities.includes(stopCity);
          const isFailed = cleanedFailedCities.includes(stopCity);

          let statusIcon, statusText, statusColor;
          if (isDelivered) {
            statusIcon = <CheckCircle className="w-4 h-4" />;
            statusText = 'Entregue';
            statusColor = 'text-green-600 bg-green-50 border-green-200';
          } else if (isFailed) {
            statusIcon = <XCircle className="w-4 h-4" />;
            statusText = 'Não Entregue';
            statusColor = 'text-red-600 bg-red-50 border-red-200';
          } else {
            statusIcon = <Clock className="w-4 h-4" />;
            statusText = 'Pendente';
            statusColor = 'text-gray-600 bg-gray-50 border-gray-200';
          }

          return (
            <div key={index} className={`flex items-center justify-between p-3 rounded-lg border ${statusColor}`}>
              <div className="flex items-center space-x-3">
                {statusIcon}
                <div>
                  <p className="font-medium text-sm">
                    {index + 1}. {stopObj.destination.city}/{stopObj.destination.state}
                  </p>
                  {stopObj.data && (
                    <p className="text-xs text-gray-500">
                      Distância: {stopObj.data.distance?.toFixed(1) || 'N/A'} km
                    </p>
                  )}
                </div>
              </div>
              <Badge variant="outline" className={statusColor}>
                {statusText}
              </Badge>
            </div>
          );
        })}
      </div>

      {currentUser && currentUser.userType === 'driver' && !localIsFinished && (
        <Button
          onClick={localButtonAction}
          disabled={loadingMapId === freight.id || !localButtonAction}
          className="w-full mt-4 bg-blue-600 hover:bg-blue-700 text-white"
        >
          {loadingMapId === freight.id ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Processando...
            </>
          ) : (
            localButtonText
          )}
        </Button>
      )}
    </div>
  );
};


export default function MeusFretesPage() {
  const [assignedFreights, setAssignedFreights] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedFreight, setExpandedFreight] = useState(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [newOccurrence, setNewOccurrence] = useState('');
  const [showOccurrenceForm, setShowOccurrenceForm] = useState(null);
  const [loadingMapId, setLoadingMapId] = useState(null);
  const [successMessage, setSuccessMessage] = useState('');
  const [showImageModal, setShowImageModal] = useState(false);
  const [currentImagePreview, setCurrentImagePreview] = useState('');
  const [showDeliveryConfirmModal, setShowDeliveryConfirmModal] = useState(false);
  const [pendingDelivery, setPendingDelivery] = useState(null);
  const [showNotDeliveredForm, setShowNotDeliveredForm] = useState(false);
  const [notDeliveredReason, setNotDeliveredReason] = useState('');
  const [selectedFreight, setSelectedFreight] = useState(null);

  const [infoMessage, setInfoMessage] = useState('');
  const [pendingActions, setPendingActions] = useState([]);
  const [isSyncing, setIsSyncing] = useState(false);


  const loadFreights = async () => {
    setLoading(true);
    setError('');
    try {
      const user = await User.me();
      setCurrentUser(user);

      if (user && user.userType === 'driver' && user.assignedMapNumber && user.carrierName) {
        let freightsToProcess = [];

        // Fetch freights that are 'contracted' AND not 'delivered'
        const fetchedFreights = await FreightMap.filter({
          mapNumber: user.assignedMapNumber,
          status: 'contracted',
          selectedCarrier: user.carrierName
        });
        // Filter out locally 'delivered' freights to keep the driver's view clean
        const activeFreights = fetchedFreights.filter(f => f.trackingStatus !== 'delivered');


        if (activeFreights.length > 0) {
          freightsToProcess = activeFreights;
          // If there's a selectedFreight, try to keep it selected if it's still in the active list
          const currentSelected = selectedFreight ? activeFreights.find(f => f.id === selectedFreight.id) : null;
          setSelectedFreight(currentSelected || activeFreights[0]);
          setExpandedFreight(currentSelected ? currentSelected.id : activeFreights[0].id);
        } else {
          // This error message will be caught by the general error display or the no-freight display later
          // setError(`Nenhum frete ativo encontrado para o mapa ${user.assignedMapNumber} da transportadora ${user.carrierName}.`);
          setSelectedFreight(null); // Clear selected freight if none are active
          setExpandedFreight(null);
        }

        const processedFreights = freightsToProcess.map(freight => ({
          ...freight,
          trackingHistory: freight.trackingHistory ?
            (typeof freight.trackingHistory === 'string' ? JSON.parse(freight.trackingHistory) : freight.trackingHistory) : [],
          occurrences: freight.occurrences ?
            (typeof freight.occurrences === 'string' ? JSON.parse(freight.occurrences) : freight.occurrences) : [],
          occurrenceImages: freight.occurrenceImages ?
            (typeof freight.occurrenceImages === 'string' ? JSON.parse(freight.occurrenceImages) : freight.occurrenceImages) : [],
          deliveredStops: freight.deliveredStops ?
            (typeof freight.deliveredStops === 'string' ? JSON.parse(freight.deliveredStops) : freight.deliveredStops) : [],
          failedStops: freight.failedStops ?
            (typeof freight.failedStops === 'string' ? JSON.parse(freight.failedStops) : freight.failedStops) : [],
        }));

        setAssignedFreights(processedFreights);
      } else if (user && user.userType === 'driver') {
        setError("Informações de atribuição incompletas. Verifique seu mapa e transportadora.");
      } else {
        setAssignedFreights([]);
        setError("Acesso não autorizado. Esta página é destinada apenas a motoristas.");
      }
    } catch (error) {
      console.error('Erro ao carregar dados:', error);
      setError('Ocorreu um erro ao carregar seus fretes. Por favor, tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const loadInitialDataAndSetupListeners = async () => {
      await loadFreights();

      setPendingActions(OfflineManager.getQueue());

      const handleOnline = () => {
        setInfoMessage('Conexão restaurada. Sincronizando dados...');
        syncPendingActions();
      };
      window.addEventListener('online', handleOnline);

      if (navigator.onLine) {
        const timer = setTimeout(syncPendingActions, 2000);
        return () => clearTimeout(timer);
      }

      return () => {
        window.removeEventListener('online', handleOnline);
      };
    };

    loadInitialDataAndSetupListeners();
  }, []);

  const syncPendingActions = async () => {
    if (isSyncing || !OfflineManager.isOnline()) return;

    const queue = OfflineManager.getQueue();
    if (queue.length === 0) {
      setInfoMessage('');
      return;
    }

    setIsSyncing(true);
    setInfoMessage(`Sincronizando ${queue.length} atualizações pendentes...`);

    let successfullySyncedIds = [];
    let hadError = false;

    for (const action of queue) {
      try {
        if (action.type === 'UPDATE_FREIGHT') {
          await FreightMap.update(action.payload.freightId, action.payload.updateData);
          successfullySyncedIds.push(action.uniqueId);
        } else if (action.type === 'ADD_OCCURRENCE') {
          const freight = assignedFreights.find(f => f.id === action.payload.freightId);
          if (freight) {
            const currentOccurrences = Array.isArray(freight.occurrences) ? freight.occurrences : [];
            const updatedOccurrences = [...currentOccurrences, action.payload.occurrence];
            await FreightMap.update(action.payload.freightId, {
              occurrences: JSON.stringify(updatedOccurrences)
            });
            successfullySyncedIds.push(action.uniqueId);
          } else {
            console.warn(`Freight ${action.payload.freightId} not found for occurrence sync, assuming it was deleted or is no longer relevant.`);
            successfullySyncedIds.push(action.uniqueId); // Remove from queue if freight not found
          }
        } else if (action.type === 'UPLOAD_IMAGE') {
          // If the file content (Base64) was stored in action.payload.file, it needs to be converted back to a File object or Blob.
          // For simplicity, assuming UploadFile can handle whatever format was queued, or that OfflineManager converts it.
          // In a robust solution, you'd store Base64 or a local path.
          // For this example, let's assume it's a Base64 string that UploadFile can handle if it expects string, or is re-created as a Blob.
          const { file_url } = await UploadFile({ file: action.payload.file });
          const freight = assignedFreights.find(f => f.id === action.payload.freightId);
          if (freight) {
            const currentImages = Array.isArray(freight.occurrenceImages) ? freight.occurrenceImages : [];
            const newImageData = { ...action.payload.imageData, url: file_url };
            const updatedImages = [...currentImages, newImageData];
            await FreightMap.update(action.payload.freightId, {
              occurrenceImages: JSON.stringify(updatedImages)
            });
            successfullySyncedIds.push(action.uniqueId);
          } else {
            console.warn(`Freight ${action.payload.freightId} not found for image upload sync, assuming it was deleted or is no longer relevant.`);
            successfullySyncedIds.push(action.uniqueId); // Remove from queue if freight not found
          }
        }
      } catch (error) {
        console.error('Falha ao sincronizar ação:', action, error);
        setError('Falha ao sincronizar uma atualização. Verifique sua conexão e tente novamente.');
        hadError = true;
        break;
      }
    }

    const newQueue = queue.filter(action => !successfullySyncedIds.includes(action.uniqueId));
    OfflineManager.saveQueue(newQueue);
    setPendingActions(newQueue);
    setIsSyncing(false);

    if (newQueue.length === 0 && !hadError) {
      setSuccessMessage('Todas as atualizações foram sincronizadas com sucesso!');
      setInfoMessage('');
      await loadFreights();
      setTimeout(() => setSuccessMessage(''), 3000);
    } else if (hadError) {
      setInfoMessage('Sincronização pausada devido a um erro. Tente novamente.');
    } else {
      setInfoMessage(`Ainda há ${newQueue.length} atualizações pendentes. Verifique o console para erros.`);
    }
  };

  // NEW/REPLACED comprehensive update function for tracking status, history, delivered/failed stops
  const handleUpdateTracking = async (freight, updateType, payload = {}) => {
    if (!freight || !currentUser) {
      setLoadingMapId(null);
      return;
    }

    setLoadingMapId(freight.id);
    setError('');
    setSuccessMessage('');
    setInfoMessage('');

    const now = getBrazilIsoNow();
    const uniqueActionId = `action_${Date.now()}_${freight.id}`;

    let currentTrackingHistory = Array.isArray(freight.trackingHistory) ? freight.trackingHistory : [];
    let currentDeliveredStops = Array.isArray(freight.deliveredStops) ? freight.deliveredStops : [];
    let currentFailedStops = Array.isArray(freight.failedStops) ? freight.failedStops : [];
    let newTrackingStatus = freight.trackingStatus;
    let newHistoryEntries = [];
    let isFreightFullyResolved = false;

    const allStops = extractAllStops(freight.routeData);

    // --- Core Logic based on updateType ---
    if (updateType === 'initial_status_change') {
      const { newStatus } = payload;
      newTrackingStatus = newStatus;
      let historyMessage = '';
      if (newStatus === 'loading') {
        historyMessage = 'Carregamento iniciado.';
      } else if (newStatus === 'in_transit') {
        const firstStop = allStops[0]?.destination;
        historyMessage = `Viagem iniciada. Em trânsito para ${firstStop?.city || 'o primeiro destino'}.`;
      } else if (newStatus === 'delivered') { // This is for overall freight completion via button
        historyMessage = 'Frete finalizado. Todas as entregas concluídas.';
        isFreightFullyResolved = true;
      }
      newHistoryEntries.push({
        uniqueId: `${uniqueActionId}_status`,
        status: newTrackingStatus,
        message: historyMessage,
        timestamp: now,
        driverCpf: currentUser.cpf,
        driverName: currentUser.fullName
      });
    }
    else if (updateType === 'confirm_delivery') {
      const { stopToDeliver } = payload;
      const stopCityClean = stopToDeliver.city.trim();

      const cleanedDeliveredCities = currentDeliveredStops.map(s => {
        const parts = s.split(':');
        return (parts.length > 1 ? parts[1] : s).split('/')[0].trim();
      });

      if (cleanedDeliveredCities.includes(stopCityClean)) {
        console.warn(`Attempted to re-confirm already delivered stop: ${stopCityClean}`);
        setLoadingMapId(null);
        setSuccessMessage('Esta entrega já havia sido confirmada.');
        return;
      }

      currentDeliveredStops = [...currentDeliveredStops, `${stopToDeliver.city}/${stopToDeliver.state}`];
      currentFailedStops = currentFailedStops.filter(failedStr => {
        const parts = failedStr.split(':');
        const failedCity = (parts.length > 1 ? parts[1] : failedStr).split('/')[0].trim();
        return failedCity !== stopCityClean;
      });

      newHistoryEntries.push({
        uniqueId: `${uniqueActionId}_stop_delivery`,
        status: 'in_transit', // Status remains in_transit as long as other stops pending
        message: `Entrega em ${stopToDeliver.city}/${stopToDeliver.state} foi concluída.`,
        timestamp: now,
        driverCpf: currentUser.cpf,
        driverName: currentUser.fullName
      });

      const allResolvedCities = [...new Set([
        ...currentDeliveredStops.map(s => s.split('/')[0].trim()),
        ...currentFailedStops.map(fs => {
          const parts = fs.split(':');
          return (parts.length > 1 ? parts[1] : fs).split('/')[0].trim();
        })
      ])];

      const allFreightStopsResolved = allStops.every(stopObj => allResolvedCities.includes(stopObj.destination.city.trim()));

      if (allFreightStopsResolved) {
        newTrackingStatus = 'delivered';
        isFreightFullyResolved = true;
        newHistoryEntries.push({
          uniqueId: `${uniqueActionId}_freight_finalized_all_stops`,
          status: 'delivered',
          message: 'Frete finalizado. Todas as paradas concluídas ou resolvidas.',
          timestamp: now,
          driverCpf: currentUser.cpf,
          driverName: currentUser.fullName
        });
      } else {
        newTrackingStatus = 'in_transit';
        const nextStopToProcess = allStops.find(stop => {
          const stopCity = stop.destination.city.trim();
          return !allResolvedCities.includes(stopCity);
        });
        if (nextStopToProcess) {
          newHistoryEntries.push({
            uniqueId: `${uniqueActionId}_next_stop_transit_confirm`,
            status: 'in_transit',
            message: `Seguindo viagem para ${nextStopToProcess.destination.city}/${nextStopToProcess.destination.state}.`,
            timestamp: now,
            driverCpf: currentUser.cpf,
            driverName: currentUser.fullName
          });
        }
      }
    }
    else if (updateType === 'not_delivered') {
      const { stopToDeliver, reason } = payload;
      if (!reason.trim()) {
        alert('Por favor, informe o motivo da não entrega.');
        setLoadingMapId(null);
        return;
      }
      const stopCityClean = stopToDeliver.city.trim();

      currentFailedStops = [...currentFailedStops, `${reason.trim()}: ${stopToDeliver.city}/${stopToDeliver.state}`];
      currentDeliveredStops = currentDeliveredStops.filter(deliveredStr => {
        const deliveredCity = deliveredStr.split('/')[0].trim();
        return deliveredCity !== stopCityClean;
      });

      newHistoryEntries.push({
        uniqueId: `${uniqueActionId}_stop_not_delivered`,
        status: 'delivery_not_completed',
        message: `Entrega em ${stopToDeliver.city}/${stopToDeliver.state} não foi realizada. Motivo: ${reason.trim()}.`,
        timestamp: now,
        driverCpf: currentUser.cpf,
        driverName: currentUser.fullName
      });

      const allResolvedCities = [...new Set([
        ...currentDeliveredStops.map(s => s.split('/')[0].trim()),
        ...currentFailedStops.map(fs => {
          const parts = fs.split(':');
          return (parts.length > 1 ? parts[1] : fs).split('/')[0].trim();
        })
      ])];

      const allFreightStopsResolved = allStops.every(stopObj => allResolvedCities.includes(stopObj.destination.city.trim()));

      if (allFreightStopsResolved) {
        newTrackingStatus = 'delivered';
        isFreightFullyResolved = true;
        newHistoryEntries.push({
          uniqueId: `${uniqueActionId}_freight_finalized_all_stops_failed`,
          status: 'delivered',
          message: 'Frete finalizado com todas as paradas resolvidas (entregues ou não).',
          timestamp: now,
          driverCpf: currentUser.cpf,
          driverName: currentUser.fullName
        });
      } else {
        newTrackingStatus = 'in_transit';
        const nextStopToProcess = allStops.find(stop => {
          const stopCity = stop.destination.city.trim();
          return !allResolvedCities.includes(stopCity);
        });
        if (nextStopToProcess) {
          newHistoryEntries.push({
            uniqueId: `${uniqueActionId}_next_stop_transit_not_delivered`,
            status: 'in_transit',
            message: `Seguindo viagem para ${nextStopToProcess.destination.city}/${nextStopToProcess.destination.state}.`,
            timestamp: now,
            driverCpf: currentUser.cpf,
            driverName: currentUser.fullName
          });
        }
      }
    }

    // Ensure updatedHistory is always defined by combining current history with new entries.
    const updatedHistory = [...currentTrackingHistory, ...newHistoryEntries];

    const updatedFreight = {
      ...freight,
      trackingStatus: newTrackingStatus,
      trackingHistory: updatedHistory,
      deliveredStops: currentDeliveredStops,
      failedStops: currentFailedStops,
    };

    let finalAssignedFreightsList;
    if (isFreightFullyResolved) {
      finalAssignedFreightsList = assignedFreights.filter(f => f.id !== freight.id);
      setSelectedFreight(null);
      // ✅ AJUSTE: Limpar o frete expandido da tela quando ele é finalizado
      setExpandedFreight(null);
      setSuccessMessage('🎉 Todas as entregas foram concluídas! Frete finalizado.');
    } else {
      finalAssignedFreightsList = assignedFreights.map(f =>
        f.id === freight.id ? updatedFreight : f
      );
      setSelectedFreight(updatedFreight);
    }
    setAssignedFreights(finalAssignedFreightsList);

    const apiUpdates = {
      trackingStatus: updatedFreight.trackingStatus,
      trackingHistory: JSON.stringify(updatedHistory.map(({ uniqueId, ...rest }) => rest)),
      deliveredStops: JSON.stringify(updatedFreight.deliveredStops),
      failedStops: JSON.stringify(updatedFreight.failedStops),
    };

    if (!OfflineManager.isOnline()) {
      setInfoMessage(`Você está offline. A atualização foi salva e será enviada quando houver conexão.`);
      const action = {
        uniqueId: uniqueActionId,
        type: 'UPDATE_FREIGHT',
        payload: {
          freightId: freight.id,
          updateData: apiUpdates,
        },
      };
      OfflineManager.addToQueue(action);
      setPendingActions(OfflineManager.getQueue());
      setLoadingMapId(null);
      return;
    }

    try {
      await FreightMap.update(freight.id, apiUpdates);
      await loadFreights();

      if (!isFreightFullyResolved) {
        setSuccessMessage('Atualização realizada com sucesso!');
        setTimeout(() => setSuccessMessage(''), 3000);
      }
    } catch (error) {
      console.error('Erro ao atualizar online:', error);
      setError('Falha na comunicação. Sua atualização foi salva e será enviada em breve.');
      const action = {
        uniqueId: `error_${uniqueActionId}`,
        type: 'UPDATE_FREIGHT',
        payload: {
          freightId: freight.id,
          updateData: apiUpdates,
        },
      };
      OfflineManager.addToQueue(action);
      setPendingActions(OfflineManager.getQueue());
    } finally {
      setLoadingMapId(null);
    }
  };


  // Handles general status updates like waiting -> loading, loading -> in_transit
  const handleInitialStatusUpdate = async (freight, newStatus) => {
    await handleUpdateTracking(freight, 'initial_status_change', { newStatus });
  };

  // Opens modal for delivery confirmation
  const handleUpdateStatus = async (freight, stopToDeliver) => {
    setPendingDelivery({ freight: freight, stopToDeliver });
    setShowDeliveryConfirmModal(true);
    setShowNotDeliveredForm(false);
    setNotDeliveredReason('');
  };

  // Handles confirmation of a single stop delivery
  const handleConfirmDelivery = async () => {
    if (!pendingDelivery || !currentUser) return;
    const { freight, stopToDeliver } = pendingDelivery;

    await handleUpdateTracking(freight, 'confirm_delivery', { stopToDeliver });

    setShowDeliveryConfirmModal(false);
    setPendingDelivery(null);
    setShowNotDeliveredForm(false);
    setNotDeliveredReason('');
  };

  // Opens form to justify non-delivery
  const handleShowNotDeliveredForm = () => {
    setShowNotDeliveredForm(true);
  };

  // Handles saving the reason for a non-delivered stop
  const handleSaveNotDelivered = async () => {
    if (!notDeliveredReason.trim()) {
      alert('Por favor, informe o motivo da não entrega.');
      return;
    }

    if (!pendingDelivery || !currentUser) return;
    const { freight, stopToDeliver } = pendingDelivery;

    await handleUpdateTracking(freight, 'not_delivered', { stopToDeliver, reason: notDeliveredReason });

    setShowDeliveryConfirmModal(false);
    setPendingDelivery(null);
    setShowNotDeliveredForm(false);
    setNotDeliveredReason('');
  };

  const addOccurrence = async (freightId) => {
    if (!newOccurrence.trim()) {
      alert('Por favor, descreva a ocorrência.');
      return;
    }

    setError('');
    setSuccessMessage('');
    setInfoMessage('');

    try {
      const freight = assignedFreights.find(f => f.id === freightId);
      const uniqueId = `occ_${Date.now()}`;
      const newOccurrenceData = {
        uniqueId: uniqueId,
        id: Date.now(),
        description: newOccurrence.trim(),
        timestamp: new Date().toISOString(),
        driverCpf: currentUser.cpf,
        driverName: currentUser.fullName
      };

      const updatedOccurrences = [...(freight.occurrences || []), newOccurrenceData];

      const updatedAssignedFreights = assignedFreights.map(f =>
        f.id === freightId ? { ...f, occurrences: updatedOccurrences } : f
      );
      setAssignedFreights(updatedAssignedFreights);
      setSelectedFreight(updatedAssignedFreights.find(f => f.id === freightId));
      setPendingActions(OfflineManager.getQueue());

      if (!OfflineManager.isOnline()) {
        setInfoMessage(`Você está offline. A ocorrência foi salva e será enviada quando houver conexão.`);
        const action = {
          uniqueId: uniqueId,
          type: 'ADD_OCCURRENCE',
          payload: {
            freightId: freightId,
            occurrence: { ...newOccurrenceData, uniqueId: undefined }
          },
        };
        OfflineManager.addToQueue(action);
        setPendingActions(OfflineManager.getQueue());
        setNewOccurrence('');
        setShowOccurrenceForm(null);
        return;
      }

      await FreightMap.update(freightId, {
        occurrences: JSON.stringify(updatedOccurrences.map(({ uniqueId, ...rest }) => rest))
      });

      await loadFreights();

      setNewOccurrence('');
      setShowOccurrenceForm(null);
      setSuccessMessage('Ocorrência registrada com sucesso!');
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (error) {
      console.error('Erro ao adicionar ocorrência online:', error);
      setError('Erro ao registrar ocorrência. Sua ocorrência foi salva e será enviada em breve.');
      const action = {
        uniqueId: `error_occ_${Date.now()}`,
        type: 'ADD_OCCURRENCE',
        payload: {
          freightId: freightId,
          occurrence: { description: newOccurrence.trim(), error_message: error.message, timestamp: new Date().toISOString() }
        }
      };
      OfflineManager.addToQueue(action);
      setPendingActions(OfflineManager.getQueue());
      setNewOccurrence('');
      setShowOccurrenceForm(null);
    }
  };

  const handleImageUpload = async (event, freightId) => {
    const file = event.target.files[0];
    if (!file) return;

    setUploadingImage(true);
    setError('');
    setSuccessMessage('');
    setInfoMessage('');

    const now = new Date().toISOString();
    const uniqueId = `img_${Date.now()}`;

    try {
      const freight = assignedFreights.find(f => f.id === freightId);
      const newImageData = {
        uniqueId: uniqueId,
        id: Date.now(),
        url: URL.createObjectURL(file),
        name: file.name,
        timestamp: now,
        driverCpf: currentUser.cpf,
        driverName: currentUser.fullName
      };
      const updatedImages = [...(freight.occurrenceImages || []), newImageData];

      const updatedAssignedFreights = assignedFreights.map(f =>
        f.id === freightId ? { ...f, occurrenceImages: updatedImages } : f
      );
      setAssignedFreights(updatedAssignedFreights);
      setSelectedFreight(updatedAssignedFreights.find(f => f.id === freightId));
      setPendingActions(OfflineManager.getQueue());

      if (!OfflineManager.isOnline()) {
        setInfoMessage(`Você está offline. A imagem foi salva e será enviada quando houver conexão.`);
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onloadend = () => {
          const base64File = reader.result;
          const action = {
            uniqueId: uniqueId,
            type: 'UPLOAD_IMAGE',
            payload: {
              freightId: freightId,
              file: base64File, // Store as Base64 for offline persistence
              imageData: { ...newImageData, url: undefined, uniqueId: undefined }
            },
          };
          OfflineManager.addToQueue(action);
          setPendingActions(OfflineManager.getQueue());
          setUploadingImage(false);
        };
        reader.onerror = (error) => {
          console.error("Error converting file to Base64:", error);
          setError("Erro ao preparar imagem para offline.");
          setUploadingImage(false);
        };
        return;
      }

      const { file_url } = await UploadFile({ file });
      const serverImageData = {
        id: Date.now(),
        url: file_url,
        name: file.name,
        timestamp: now,
        driverCpf: currentUser.cpf,
        driverName: currentUser.fullName
      };

      const finalUpdatedImages = [...(freight.occurrenceImages || []).filter(img => img.uniqueId !== uniqueId), serverImageData];
      await FreightMap.update(freightId, {
        occurrenceImages: JSON.stringify(finalUpdatedImages)
      });

      await loadFreights();

      setSuccessMessage('Imagem anexada com sucesso!');
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (error) {
      console.error('Erro no upload online:', error);
      setError('Erro ao fazer upload da imagem. Sua imagem foi salva e será enviada em breve.');
      // Need to re-queue with the actual file data for retry, e.g., base64
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onloadend = () => {
        const base64File = reader.result;
        const action = {
          uniqueId: `error_img_${Date.now()}`,
          type: 'UPLOAD_IMAGE',
          payload: {
            freightId: freightId,
            file: base64File,
            imageData: { name: file.name, error_message: error.message, timestamp: new Date().toISOString() }
          }
        };
        OfflineManager.addToQueue(action);
        setPendingActions(OfflineManager.getQueue());
      };
      setUploadingImage(false);
    } finally {
      setUploadingImage(false);
    }
  };

  const getStatusLabel = (status) => {
    const labels = {
      waiting: 'Aguardando',
      loading: 'Carregando',
      in_transit: 'Em Trânsito',
      delivered: 'Entregue',
      delivery_not_completed: 'Entrega Não Concluída'
    };
    return labels[status] || status;
  };

  const getStatusBadge = (status) => {
    const badges = {
      waiting: { label: 'Aguardando', color: 'bg-yellow-100 text-yellow-800' },
      loading: { label: 'Carregando', color: 'bg-blue-100 text-blue-800' },
      in_transit: { label: 'Em Trânsito', color: 'bg-purple-100 text-purple-800' },
      delivered: { label: 'Entregue', color: 'bg-green-100 text-green-800' },
      delivery_not_completed: { label: 'Entrega Não Concluída', color: 'bg-red-100 text-red-800' }
    };
    return badges[status] || { label: status, color: 'bg-gray-100 text-gray-800' };
  };

  const toggleExpanded = (freightId) => {
    setExpandedFreight(expandedFreight === freightId ? null : freightId);
    const freight = assignedFreights.find(f => f.id === freightId);
    setSelectedFreight(freight);
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Carregando seus fretes...</p>
        </div>
      </div>
    );
  }

  // ✅ CORREÇÃO: Verificar primeiro se não há currentUser ou assignedMapNumber
  if (!currentUser || !currentUser.assignedMapNumber) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 p-6">
        <div className="bg-white rounded-lg shadow-lg p-8 max-w-md w-full text-center">
          <div className="text-6xl mb-4">🚛</div>
          <h2 className="text-2xl font-bold text-gray-800 mb-4">Nenhum Frete Atribuído</h2>
          <p className="text-gray-600 mb-6">
            Você não tem fretes atribuídos no momento. Entre em contato com a administração para receber suas atribuições.
          </p>
          <Button onClick={() => window.location.reload()} className="bg-blue-600 hover:bg-blue-700">
            Atualizar Página
          </Button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 p-6">
        <div className="bg-white rounded-lg shadow-lg p-8 max-w-md w-full text-center">
          <div className="text-6xl mb-4 text-red-500">⚠️</div>
          <h2 className="text-2xl font-bold text-gray-800 mb-4">Erro</h2>
          <p className="text-gray-600 mb-6">{error}</p>
          <Button onClick={() => window.location.reload()} className="bg-red-600 hover:bg-red-700">
            Tentar Novamente
          </Button>
        </div>
      </div>
    );
  }

  // ✅ CORREÇÃO: Só depois verificar se não há fretes ou selectedFreight
  if (!assignedFreights.length || !selectedFreight) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 p-6">
        <div className="bg-white rounded-lg shadow-lg p-8 max-w-md w-full text-center">
          <div className="text-6xl mb-4">🚛</div>
          <h2 className="text-2xl font-bold text-gray-800 mb-4">Nenhum Frete Atribuído</h2>
          <p className="text-gray-600 mb-6">
            Você não tem fretes atribuídos no momento. Entre em contato com a administração para receber suas atribuições.
          </p>
          <Button onClick={() => window.location.reload()} className="bg-blue-600 hover:bg-blue-700">
            Atualizar Página
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-full overflow-x-hidden">
      {successMessage && (
        <div className="fixed top-4 right-4 bg-green-500 text-white py-2 px-4 rounded-lg shadow-md z-50">
          {successMessage}
        </div>
      )}

      <div className="mb-4 sm:mb-6">
        <div className="bg-gradient-to-r from-green-600 to-green-700 rounded-lg p-4 sm:p-6 text-white">
          <div className="flex flex-col sm:flex-row items-start sm:items-center">
            <div className="bg-white/20 p-2 sm:p-3 rounded-full mb-3 sm:mb-0 sm:mr-4">
              <Truck className="w-6 h-6 sm:w-8 sm:h-8" />
            </div>
            <div className="w-full">
              <h1 className="text-xl sm:text-2xl font-bold mb-2">Meus Fretes</h1>
              {currentUser && (
                <div className="space-y-1">
                  <p className="text-green-100 text-sm sm:text-base flex items-center">
                    <UserIcon className="w-3 h-3 sm:w-4 sm:h-4 inline mr-2" />
                    {currentUser.fullName}
                  </p>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:space-x-4 space-y-1 sm:space-y-0 text-xs sm:text-sm">
                    <span className="text-green-100">CPF: {currentUser.cpf}</span>
                    <span className="text-green-100">Tel: {currentUser.phone || 'Não informado'}</span>
                  </div>
                  {currentUser.carrierName && (
                    <p className="text-green-100 text-xs sm:text-sm">
                      Transportadora: {currentUser.carrierName}
                    </p>
                  )}
                  {currentUser.assignedMapNumber && (
                    <p className="text-green-100 text-xs sm:text-sm">
                      Mapa: {currentUser.assignedMapNumber}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {infoMessage && (
        <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-700 flex items-center gap-2">
          {isSyncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <AlertTriangle className="w-4 h-4" />}
          {infoMessage}
        </div>
      )}

      <div className="space-y-3 sm:space-y-4">
        {assignedFreights.map((freight) => {
          console.log(`[Render] Dados do frete #${freight.mapNumber}:`, {
            deliveredStops: freight.deliveredStops,
            failedStops: freight.failedStops,
            trackingStatus: freight.trackingStatus,
            routeDataExists: !!freight.routeData
          });

          let currentStatus = freight.trackingStatus || 'waiting';

          return (
            <Card key={freight.id} className="shadow-lg overflow-hidden">
              <CardHeader
                className="cursor-pointer hover:bg-gray-50 p-4"
                onClick={() => toggleExpanded(freight.id)}
              >
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start space-y-3 sm:space-y-0">
                  <div className="flex-1">
                    <CardTitle className="flex items-center text-base sm:text-lg">
                      <Package className="w-4 h-4 sm:w-5 sm:h-5 mr-2 text-green-600" />
                      Mapa {freight.mapNumber}
                    </CardTitle>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 mt-2 text-xs sm:text-sm text-gray-600">
                      <div className="flex items-center">
                        <MapPin className="w-3 h-3 sm:w-4 sm:h-4 mr-1 flex-shrink-0" />
                        <span className="truncate">{freight.origin} → {freight.destination}</span>
                      </div>
                      <div className="flex items-center">
                        <Calendar className="w-3 h-3 sm:w-4 sm:h-4 mr-1" />
                        {format(new Date(freight.loadingDate), 'dd/MM/yyyy', { locale: ptBR })}
                      </div>
                      <div className="flex items-center">
                        <Weight className="w-3 h-3 sm:w-4 sm:h-4 mr-1" />
                        {freight.weight?.toLocaleString('pt-BR')} kg
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-row sm:flex-col items-center sm:items-end gap-2">
                    <Badge className={`${getStatusBadge(currentStatus).color} text-xs`}>
                      {getStatusBadge(currentStatus).label}
                    </Badge>
                    <Button variant="outline" size="sm" className="text-xs">
                      {expandedFreight === freight.id ? 'Recolher' : 'Expandir'}
                    </Button>
                  </div>
                </div>
              </CardHeader>

              {expandedFreight === freight.id && (
                <CardContent className="pt-0 p-4">
                  <div className="space-y-4 sm:space-y-6">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                      <div className="space-y-4">
                        <div>
                          <h4 className="font-semibold text-gray-800 mb-3 text-sm sm:text-base">Detalhes da Carga</h4>
                          <div className="space-y-2 text-xs sm:text-sm bg-gray-50 rounded-lg p-3">
                            <div className="flex justify-between">
                              <span className="text-gray-600">Distância:</span>
                              <span className="font-medium">{freight.totalKm} km</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-600">Tipo de Caminhão:</span>
                              <span className="font-medium text-right">{freight.truckType}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-600">Modalidade:</span>
                              <span className="font-medium">{freight.loadingMode}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-gray-600">Transportadora:</span>
                              <span className="font-medium text-right">{freight.selectedCarrier}</span>
                            </div>
                          </div>
                        </div>

                        <div>
                          <h4 className="font-semibold text-gray-800 mb-3 text-sm sm:text-base flex items-center">
                            <FileText className="w-4 h-4 mr-2" />
                            Ocorrências
                          </h4>

                          {freight.occurrences && freight.occurrences.length > 0 && (
                            <div className="space-y-2 mb-3">
                              {freight.occurrences.map((occurrence) => (
                                <div key={occurrence.id || occurrence.uniqueId} className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                                  <p className="text-xs sm:text-sm text-gray-800">{occurrence.description}</p>
                                  <p className="text-xs text-gray-500 mt-1">
                                    {format(new Date(occurrence.timestamp), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                                  </p>
                                  {pendingActions.some(action => action.uniqueId === occurrence.uniqueId) && (
                                    <Badge variant="outline" className="border-yellow-400 text-yellow-600 bg-yellow-50 mt-1">
                                      <Clock className="w-3 h-3 mr-1" />
                                      Pendente
                                    </Badge>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {showOccurrenceForm === freight.id ? (
                            <div className="space-y-3 bg-white border rounded-lg p-3">
                              <Textarea
                                value={newOccurrence}
                                onChange={(e) => setNewOccurrence(e.target.value)}
                                placeholder="Descreva a ocorrência..."
                                rows={3}
                                className="text-sm"
                              />
                              <div className="flex gap-2">
                                <Button
                                  size="sm"
                                  onClick={() => addOccurrence(freight.id)}
                                  className="bg-orange-600 hover:bg-orange-700 text-xs"
                                  disabled={!newOccurrence.trim()}
                                >
                                  Salvar
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setShowOccurrenceForm(null);
                                    setNewOccurrence('');
                                  }}
                                  className="text-xs"
                                >
                                  Cancelar
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setShowOccurrenceForm(freight.id)}
                              className="w-full text-xs border-dashed border-orange-300 text-orange-600 hover:bg-orange-50"
                            >
                              <Plus className="w-3 h-3 mr-1" />
                              Registrar Ocorrência
                            </Button>
                          )}
                        </div>

                        <div>
                          <h4 className="font-semibold text-gray-800 mb-3 text-sm sm:text-base flex items-center">
                            <Camera className="w-4 h-4 mr-2" />
                            Anexos
                          </h4>

                          {freight.occurrenceImages && freight.occurrenceImages.length > 0 && (
                            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-3">
                              {freight.occurrenceImages.map((image, index) => (
                                <div key={image.id || image.uniqueId} className="relative group">
                                  <div className="aspect-square bg-gray-100 rounded-lg overflow-hidden border border-gray-200 hover:shadow-md transition-shadow">
                                    <img
                                      src={image.url}
                                      alt={image.name || `Ocorrência ${index + 1}`}
                                      className="w-full h-full object-cover cursor-pointer hover:scale-105 transition-transform"
                                      onClick={() => {
                                        setCurrentImagePreview(image.url);
                                        setShowImageModal(true);
                                      }}
                                    />
                                    <div className="absolute inset-0 bg-black bg-opacity-0 group-hover:bg-opacity-20 transition-all flex items-center justify-center">
                                      <Eye className="w-6 h-6 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                                    </div>
                                  </div>
                                  <div className="mt-1 text-center">
                                    <p className="text-xs text-gray-600 truncate">
                                      {image.name || `Foto ${index + 1}`}
                                    </p>
                                    <p className="text-xs text-gray-500">
                                      {format(new Date(image.timestamp), 'dd/MM HH:mm', { locale: ptBR })}
                                    </p>
                                  </div>
                                  {pendingActions.some(action => action.uniqueId === image.uniqueId) && (
                                    <Badge variant="outline" className="absolute top-1 right-1 border-yellow-400 text-yellow-600 bg-yellow-50 text-xs px-2 py-1 flex items-center">
                                      <Clock className="w-3 h-3 mr-1" />
                                      Pendente
                                    </Badge>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          <div className="relative">
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleImageUpload(e, freight.id)}
                              disabled={uploadingImage}
                              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                            />
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={uploadingImage}
                              className="w-full text-xs border-dashed border-blue-300 text-blue-600 hover:bg-blue-50"
                            >
                              {uploadingImage ? (
                                <>
                                  <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                                  Enviando...
                                </>
                              ) : (
                                <>
                                  <Camera className="w-3 h-3 mr-1" />
                                  Anexar Foto
                                </>
                              )}
                            </Button>
                          </div>
                        </div>

                        {freight.routeInfo && (
                          <div>
                            <h4 className="font-semibold text-gray-800 mb-2 text-sm sm:text-base">Observações da Rota</h4>
                            <p className="text-xs sm:text-sm text-gray-600 bg-gray-50 p-3 rounded-lg">
                              {freight.routeInfo}
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="mt-4 p-4 bg-gray-50 rounded-lg">
                        <h4 className="font-semibold text-gray-800 mb-3 text-sm sm:text-base">Roteiro Detalhado</h4>
                        {freight.routeData ? (
                          <RouteStopsDisplay
                            freight={freight}
                            currentUser={currentUser}
                            deliveredStops={freight.deliveredStops || []}
                            failedStops={freight.failedStops || []}
                            handleUpdateStatus={handleUpdateStatus}
                            loadingMapId={loadingMapId}
                            setLoadingMapId={setLoadingMapId}
                            handleInitialStatusUpdate={handleInitialStatusUpdate}
                            loadFreights={loadFreights}
                          />
                        ) : (
                          <div className="text-sm text-gray-500 text-center py-4">
                            Nenhum detalhe de rota disponível para o progresso de entrega.
                          </div>
                        )}
                        <h4 className="font-semibold text-gray-800 mb-3 text-sm sm:text-base mt-6">Histórico do Frete</h4>
                        <TrackingTimeline
                          history={freight.trackingHistory || []}
                          getStatusLabel={getStatusLabel}
                          pendingActionIds={pendingActions.map(a => a.uniqueId)}
                        />
                      </div>
                    </div>

                    {freight.routeData && (
                      <div className="mt-4 sm:mt-6">
                        <h4 className="font-semibold text-gray-800 mb-3 text-sm sm:text-base flex items-center">
                          <Route className="w-4 h-4 sm:w-5 sm:h-5 mr-2" />
                          Visualização no Mapa
                        </h4>
                        <div className="w-full">
                          <RouteMapComponent
                            origin={freight.routeData.origin?.coordinates}
                            destination={freight.routeData.destination?.coordinates}
                            waypoints={freight.routeData.waypoints}
                            route={freight.routeData.routes?.economic || freight.routeData.routes?.shortest}
                            currentUser={currentUser}
                            height="300px"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </CardContent>
              )}
              <CardFooter className="bg-gray-50 p-3 flex justify-between items-center"></CardFooter>
            </Card>
          );
        })}
      </div>

      {showDeliveryConfirmModal && pendingDelivery && (
        <Dialog open={showDeliveryConfirmModal} onOpenChange={setShowDeliveryConfirmModal}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center">
                <CheckCircle className="w-5 h-5 mr-2 text-blue-600" />
                Confirmar Entrega
              </DialogTitle>
            </DialogHeader>

            {!showNotDeliveredForm ? (
              <>
                <div className="py-4">
                  <p className="text-gray-700 text-center text-lg">
                    A entrega em <span className="font-bold">{pendingDelivery.stopToDeliver.city}</span> foi concluída?
                  </p>
                </div>
                <DialogFooter className="grid grid-cols-2 gap-3">
                  <Button
                    variant="destructive"
                    onClick={handleShowNotDeliveredForm}
                    disabled={loadingMapId === pendingDelivery.freight.id}
                  >
                    Não
                  </Button>
                  <Button
                    onClick={handleConfirmDelivery}
                    disabled={loadingMapId === pendingDelivery.freight.id}
                    className="bg-green-600 hover:bg-green-700"
                  >
                    Sim
                  </Button>
                </DialogFooter>
              </>
            ) : (
              <>
                <div className="py-4 space-y-4">
                  <p className="text-gray-700">
                    Por que a entrega em <span className="font-bold">{pendingDelivery.stopToDeliver.city}</span> não foi realizada?
                  </p>
                  <Textarea
                    value={notDeliveredReason}
                    onChange={(e) => setNotDeliveredReason(e.target.value)}
                    placeholder="Descreva o motivo (ex: destinatário ausente, endereço não localizado, etc.)"
                    rows={3}
                    className="w-full"
                  />
                </div>
                <DialogFooter className="grid grid-cols-2 gap-3">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setShowNotDeliveredForm(false);
                      setNotDeliveredReason('');
                    }}
                  >
                    Voltar
                  </Button>
                  <Button
                    onClick={handleSaveNotDelivered}
                    disabled={!notDeliveredReason.trim() || loadingMapId === pendingDelivery.freight.id}
                    className="bg-orange-600 hover:bg-orange-700"
                  >
                    Confirmar
                  </Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={showImageModal} onOpenChange={setShowImageModal}>
        <DialogContent className="max-w-4xl max-h-[90vh] p-4">
          <DialogHeader>
            <DialogTitle>Visualização da Imagem</DialogTitle>
          </DialogHeader>
          <div className="flex justify-center items-center">
            <img
              src={currentImagePreview}
              alt="Imagem da Ocorrência"
              className="max-w-full max-h-[70vh] object-contain rounded-lg"
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const TrackingTimeline = ({ history, getStatusLabel, pendingActionIds }) => {
  if (!history || history.length === 0) {
    return <p className="text-gray-500 text-center py-4">Nenhum histórico de rastreamento disponível.</p>;
  }

  return (
    <div className="space-y-6">
      {history.slice().reverse().map((item, index) => {
        const isPending = item.uniqueId && pendingActionIds.includes(item.uniqueId);
        return (
          <div key={item.uniqueId || index} className="flex gap-4">
            <div className="flex flex-col items-center">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center ${index === 0 ? 'bg-green-500' : 'bg-gray-300'}`}>
                <CheckCircle className="w-5 h-5 text-white" />
              </div>
              {index < history.length - 1 && <div className="w-px h-full bg-gray-300"></div>}
            </div>
            <div className="pb-6 flex-1">
              <div className="flex items-center gap-2">
                <p className="font-semibold text-gray-800">{getStatusLabel(item.status)}</p>
                {isPending && (
                  <Badge variant="outline" className="border-yellow-400 text-yellow-600 bg-yellow-50">
                    <Clock className="w-3 h-3 mr-1" />
                    Pendente
                  </Badge>
                )}
              </div>
              <p className="text-sm text-gray-500">{format(parseISO(item.timestamp), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}</p>
              <p className="text-sm text-gray-600 mt-1">{item.message}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
};
