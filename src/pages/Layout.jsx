
import React, { useState, useEffect, useCallback } from 'react';
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { Truck, FileText, HandshakeIcon, CheckCircle, BarChart, UserCircle, Settings, LogOut, User as UserIconSolid, Package, Building, BarChart2, BarChart4, ChevronUp } from "lucide-react";
import { User, FreightMap } from "@/components/ApiDatabase";
import { BarChart as BarChartIconLucide }
from "lucide-react";
import { Button } from "@/components/ui/button";
import { 
  Popover,
  PopoverContent,
  PopoverTrigger
} from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";

import RouteGuard from '../components/RouteGuard';

export default function Layout({ children, currentPageName }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showUserModal, setShowUserModal] = useState(false);
  const [notificationCount, setNotificationCount] = useState(0);
  const [lastReadTimestamp, setLastReadTimestamp] = useState(null);
  // ✅ NOVOS ESTADOS PARA NOTIFICAÇÃO DE CONTRATADOS (anexos para admin/user)
  const [contractedNotificationCount, setContractedNotificationCount] = useState(0);
  const [lastReadContractedTimestamp, setLastReadContractedTimestamp] = useState(null);
  // ✅ NOVOS ESTADOS PARA NOTIFICAÇÃO DE FRETE CONTRATADO PARA TRANSPORTADORA
  const [carrierWinNotificationCount, setCarrierWinNotificationCount] = useState(0);
  const [lastReadCarrierWinTimestamp, setLastReadCarrierWinTimestamp] = useState(null);
  
  // ✅ NOVO ESTADO: Para controlar a visibilidade do botão "voltar ao topo"
  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    loadUser();
  }, []);

  // ✅ CORREÇÃO: Envolver toBrazilDateTime em useCallback
  const toBrazilDateTime = useCallback((dateString) => {
    if (!dateString) return new Date();
    const date = new Date(dateString);
    // Return a new Date object constructed from the localized string,
    // which effectively gives a Date object representing the time in the specified timezone.
    return new Date(date.toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit' // Added second for more precision in comparisons if needed
    }));
  }, []); // Empty dependency array means this function is memoized and stable

  // Efeito para carregar o timestamp do localStorage QUANDO o usuário muda.
  useEffect(() => {
    if (currentUser) {
      // Timestamp para Negociação
      const storedNegotiationTimestamp = localStorage.getItem(`lastRead_${currentUser.userType}_${currentUser.id}`);
      setLastReadTimestamp(storedNegotiationTimestamp ? new Date(storedNegotiationTimestamp) : new Date(0));

      // Timestamp para Contratados (anexos para admin/user)
      if (currentUser.userType === 'admin' || currentUser.userType === 'user') {
        const storedContractedTimestamp = localStorage.getItem(`lastReadContracted_${currentUser.id}`);
        setLastReadContractedTimestamp(storedContractedTimestamp ? new Date(storedContractedTimestamp) : new Date(0));
      } else {
        // Limpa para transportadoras, pois esta notificação não é para elas
        setLastReadContractedTimestamp(null); 
      }

      // ✅ NOVO: Timestamp para fretes ganhos (apenas para carrier)
      if (currentUser.userType === 'carrier') {
        const storedCarrierWinTimestamp = localStorage.getItem(`lastReadCarrierWin_${currentUser.id}`);
        setLastReadCarrierWinTimestamp(storedCarrierWinTimestamp ? new Date(storedCarrierWinTimestamp) : new Date(0));
      } else {
        // Limpa para outros tipos de usuário, pois esta notificação não é para eles
        setLastReadCarrierWinTimestamp(null);
      }
    } else {
      setLastReadTimestamp(null);
      setLastReadContractedTimestamp(null);
      setLastReadCarrierWinTimestamp(null); // Limpa ao deslogar
    }
  }, [currentUser]);

  // Efeito para buscar notificações de NEGOCIAÇÃO
  useEffect(() => {
    if (!currentUser || lastReadTimestamp === null) { // Aguarda até o lastReadTimestamp ser inicializado
      setNotificationCount(0);
      return;
    }

    const fetchNotifications = async () => {
      try {
        let count = 0;
        const readTimestamp = lastReadTimestamp;

        if (currentUser.userType === 'carrier') {
          const negotiatingMaps = await FreightMap.filter({
            status: 'negotiating',
            selectedCarrier: currentUser.carrierName,
          });
          count = negotiatingMaps.filter(map => {
            const hasProposal = map.carrierProposals && map.carrierProposals[currentUser.carrierName];
            const mapCreatedAt = toBrazilDateTime(map.created_date);
            return !hasProposal && mapCreatedAt > readTimestamp;
          }).length;
        } else { // Admin ou User
          const negotiatingMaps = await FreightMap.filter({ status: 'negotiating' });
          count = negotiatingMaps.filter(map => {
            if (!map.carrierProposals || Object.keys(map.carrierProposals).length === 0) {
              return false;
            }
            const mapUpdatedAt = toBrazilDateTime(map.updated_date || map.created_date);
            return mapUpdatedAt > readTimestamp;
          }).length;
        }
        setNotificationCount(count);
      } catch (error) {
        console.error("Erro ao buscar notificações:", error);
      }
    };
    
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 30000);

    return () => clearInterval(interval);
  }, [currentUser, lastReadTimestamp, toBrazilDateTime]); // `toBrazilDateTime` is now stable

  // EFEITO: Buscar notificações de CONTRATADOS (anexos para admin/user)
  useEffect(() => {
    // Roda apenas para admin/user e quando o timestamp estiver carregado
    if (!currentUser || (currentUser.userType !== 'admin' && currentUser.userType !== 'user') || lastReadContractedTimestamp === null) {
      setContractedNotificationCount(0);
      return;
    }

    const fetchContractedNotifications = async () => {
      try {
        const contractedFreights = await FreightMap.filter({ status: 'contracted' });
        
        const newUploads = contractedFreights.filter(map => {
          // Verifica se há anexos
          if (!map.invoiceUrls || map.invoiceUrls.length === 0) {
            return false;
          }
          // Encontra o anexo mais recente
          // Nota: Assumimos que cada invoiceUrl object tem uma propriedade `uploadedAt`
          const latestInvoice = map.invoiceUrls.reduce((latest, current) => {
            const latestDate = new Date(latest.uploadedAt);
            const currentDate = new Date(current.uploadedAt);
            return currentDate > latestDate ? current : latest;
          });
          // Compara a data do anexo mais recente com a data da última leitura
          const uploadDate = toBrazilDateTime(latestInvoice.uploadedAt);
          return uploadDate > lastReadContractedTimestamp;
        });

        setContractedNotificationCount(newUploads.length);
      } catch (error) {
        console.error("Erro ao buscar notificações de contratados:", error);
      }
    };
    
    fetchContractedNotifications();
    const interval = setInterval(fetchContractedNotifications, 30000); // Verifica a cada 30s

    return () => clearInterval(interval);
  }, [currentUser, lastReadContractedTimestamp, toBrazilDateTime]); // `toBrazilDateTime` is now stable.

  // ✅ NOVO EFEITO: Buscar notificações de FRETE GANHO (para transportadora)
  useEffect(() => {
    if (!currentUser || currentUser.userType !== 'carrier' || lastReadCarrierWinTimestamp === null) {
      setCarrierWinNotificationCount(0);
      return;
    }

    const fetchWinNotifications = async () => {
      try {
        const contractedFreights = await FreightMap.filter({ 
          status: 'contracted',
          selectedCarrier: currentUser.carrierName,
        });
        
        const newWins = contractedFreights.filter(map => {
          if (!map.contractedAt) return false; // Ensure 'contractedAt' field exists
          const contractedDate = toBrazilDateTime(map.contractedAt);
          return contractedDate > lastReadCarrierWinTimestamp;
        });

        setCarrierWinNotificationCount(newWins.length);
      } catch (error) {
        console.error("Erro ao buscar notificações de fretes ganhos:", error);
      }
    };

    fetchWinNotifications();
    const interval = setInterval(fetchWinNotifications, 30000);

    return () => clearInterval(interval);
  }, [currentUser, lastReadCarrierWinTimestamp, toBrazilDateTime]); // `toBrazilDateTime` is now stable

  // ✅ NOVO useEffect: Para detectar scroll da página
  useEffect(() => {
    const handleScroll = () => {
      // Mostrar botão quando rolar mais de 300px
      setShowScrollTop(window.scrollY > 300);
    };

    window.addEventListener('scroll', handleScroll);
    
    // Cleanup do event listener
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const loadUser = async () => {
    try {
      const user = await User.me();
      setCurrentUser(user);
    } catch (err) {
      console.log("No user authenticated, continuing without auth");
    }
    setLoading(false);
  };

  const simulateLogin = async (userType = 'admin') => {
    try {
      const users = await User.list();
      let user = users.find(u => u.userType === userType);
      
      if (!user) {
        user = await User.create({
          fullName: userType === 'admin' ? 'Administrador Sistema' : (userType === 'carrier' ? 'Transportadora Demo' : (userType === 'driver' ? 'Motorista Demo' : 'Usuário Demo')),
          username: userType,
          email: `${userType}@unionagro.com`,
          password: '123456',
          userType: userType,
          carrierName: userType === 'carrier' ? 'Transportadora Demo' : null,
          active: true
        });
      }
      
      await User.login(user.username, '123456');
      setCurrentUser(user);
      setShowUserModal(false);
    } catch (error) {
      console.error(`Error simulating login: - ${error.message}`);
      if (error.message.includes('está em uso')) {
        const users = await User.list();
        const existingUser = users.find(u => u.username === userType);
        if (existingUser) {
          await User.login(existingUser.username, '123456');
          setCurrentUser(existingUser);
          setShowUserModal(false);
        }
      }
    }
  };

  const handleLogout = async () => {
    try {
      await User.logout();
    } catch (error) {
      console.error('Erro no logout:', error);
    }
    setCurrentUser(null);
    window.location.href = createPageUrl('Login');
  };

  const getUserTypeInfo = (userType) => {
    switch (userType) {
      case 'admin':
        return { label: 'Administrador', color: 'bg-red-100 text-red-700 border-red-200', icon: '👑' };
      case 'carrier':
        return { label: 'Transportadora', color: 'bg-blue-100 text-blue-700 border-blue-200', icon: '🚛' };
      case 'driver':
        return { label: 'Motorista', color: 'bg-yellow-100 text-yellow-700 border-yellow-200', icon: '🚚' };
      default:
        return { label: 'Usuário', color: 'bg-gray-100 text-gray-700 border-gray-200', icon: '👤' };
    }
  };

  // Definir navegação baseada no tipo de usuário
  const getNavigationForUser = (userType) => {
    const baseNavigation = [
      { name: 'Cotação', path: 'Quote', icon: FileText },
      { name: 'Negociação', path: 'Negotiation', icon: HandshakeIcon },
      { name: 'Contratados', path: 'Contracted', icon: CheckCircle },
      { name: 'Relatórios', path: 'Reports', icon: BarChart },
      { name: 'Gráficos', path: 'ChartsPage', icon: BarChart4 },
    ];

    const adminOnlyPages = [
      { name: 'Usuários', path: 'Users', icon: UserCircle },
      { name: 'Tipos Caminhão', path: 'TruckTypes', icon: Truck },
      { name: 'Transportadoras', path: 'Carriers', icon: Building },
    ];

    const carrierPages = [
      { name: 'Negociação', path: 'Negotiation', icon: HandshakeIcon },
      { name: 'Fretes Fechados', path: 'Contracted', icon: Package },
    ];

    // ✅ NOVA NAVEGAÇÃO: Para motoristas
    const driverPages = [
      { name: 'Meus Fretes', path: 'MeusFretes', icon: Truck },
    ];

    switch (userType) {
      case 'admin':
        return [...baseNavigation, ...adminOnlyPages];
      case 'carrier':
        return carrierPages;
      case 'driver':
        return driverPages;
      case 'user':
      default:
        return baseNavigation;
    }
  };

  // Função para marcar as notificações de NEGOCIAÇÃO como lidas
  const markNotificationsAsRead = () => {
    if (!currentUser) return;
    const now = new Date();
    setNotificationCount(0);
    setLastReadTimestamp(now);
    localStorage.setItem(`lastRead_${currentUser.userType}_${currentUser.id}`, now.toISOString());
  };

  // Função: Marcar notificações de CONTRATADOS (anexos) como lidas (para admin/user)
  const markContractedAsRead = () => {
    if (!currentUser || (currentUser.userType !== 'admin' && currentUser.userType !== 'user')) return;
    const now = new Date();
    setContractedNotificationCount(0);
    setLastReadContractedTimestamp(now);
    localStorage.setItem(`lastReadContracted_${currentUser.id}`, now.toISOString());
  };

  // ✅ NOVA FUNÇÃO: Marcar notificações de FRETE GANHO como lidas (para transportadora)
  const markCarrierWinAsRead = () => {
    if (!currentUser || currentUser.userType !== 'carrier') return;
    const now = new Date();
    setCarrierWinNotificationCount(0);
    setLastReadCarrierWinTimestamp(now);
    localStorage.setItem(`lastReadCarrierWin_${currentUser.id}`, now.toISOString());
  };

  // ✅ NOVA FUNÇÃO: Para rolar suavemente até o topo
  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: 'smooth'
    });
  };

  const visibleNavigation = currentUser ? getNavigationForUser(currentUser.userType) : [];

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-green-50 to-green-100 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
      </div>
    );
  }

  return (
    <RouteGuard currentPageName={currentPageName}>
      <div className="min-h-screen bg-gradient-to-br from-green-50 to-green-100">
        {/* ✅ CORRIGIDO: Removido o atributo 'jsx' inválido */}
        <style>{`
          :root {
            --primary-color: #008B45;
            --secondary-color: #8BC34A;
            --accent-color: #CDDC39;
            --background-start: #F1F8E9;
            --background-end: #E8F5E9;
            --text-dark: #2c3e50;
            --text-light: #f8fafc;
          }
        `}</style>
        
        <div 
          className="bg-cover bg-center h-16 sm:h-20 md:h-20 relative" 
          style={{ 
            backgroundImage: 'url(backend/uploads/fundo.png)',
            backgroundPosition: 'center 95%',
            backgroundRepeat: 'no-repeat',
            backgroundSize: 'cover'
          }}
        >
          <div className="absolute inset-0 bg-black bg-opacity-40"></div>
          <div className="container mx-auto px-4 h-full flex items-center relative z-10">
            <div className="flex items-center">
              <div className="bg-white p-1 rounded-full mr-2 sm:mr-4 h-12 w-12 sm:h-16 sm:w-16 flex items-center justify-center">
                <img 
                  src="backend/uploads/logo.png" 
                  alt="UnionAgro Logo" 
                  className="h-10 w-10 sm:h-14 sm:w-14 rounded-full object-contain"
                />
              </div>
              <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-white">
                UnionAgro
              </h1>
            </div>
          </div>
        </div>

        <div className="container mx-auto px-4 py-4 sm:py-6 md:py-8 -mt-4 sm:-mt-6">
          {/* ✅ ATUALIZADO: User Control Bar responsivo */}
          <div className="bg-white rounded-xl shadow-lg p-4 sm:p-6 mb-4 sm:mb-6 border border-gray-200">
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 sm:gap-4">
              <div className="flex items-start sm:items-center w-full lg:w-auto">
                <div className="bg-gradient-to-r from-green-400 to-green-600 p-2 sm:p-3 rounded-full shadow-lg flex-shrink-0">
                  <UserIconSolid className="w-4 h-4 sm:w-6 sm:h-6 text-white" />
                </div>
                <div className="ml-3 sm:ml-4 flex-1 min-w-0">
                  <p className="text-xs sm:text-sm text-gray-500 font-medium">Sistema de Fretes UnionAgro</p>
                  {currentUser ? (
                    <div className="mt-1">
                      <h3 className="text-sm sm:text-lg font-bold text-gray-800 flex flex-col sm:flex-row sm:items-center">
                        <span className="flex items-center">
                          <span className="mr-2">{getUserTypeInfo(currentUser.userType).icon}</span>
                          <span className="truncate">{currentUser.fullName}</span>
                        </span>
                        {currentUser.carrierName && (
                          <span className="text-xs sm:text-sm text-blue-600 font-normal sm:ml-2 mt-1 sm:mt-0">
                            ({currentUser.carrierName})
                          </span>
                        )}
                      </h3>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 mt-1">
                        <Badge className={`${getUserTypeInfo(currentUser.userType).color} text-xs font-medium w-fit`}>
                          {getUserTypeInfo(currentUser.userType).label}
                        </Badge>
                        {/* ✅ REMOVIDO: Badge do email */}
                      </div>
                    </div>
                  ) : (
                    <h3 className="text-sm sm:text-lg font-bold text-gray-800">Acesso Público</h3>
                  )}
                </div>
              </div>
              
              <div className="flex gap-2 sm:gap-3 w-full lg:w-auto justify-end">
                {!currentUser ? (
                  <Popover open={showUserModal} onOpenChange={setShowUserModal}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="hover:bg-green-50 border-green-300 text-xs sm:text-sm px-3 sm:px-4 py-2">
                        <Settings className="w-3 h-3 sm:w-4 sm:h-4 mr-1 sm:mr-2" />
                        <span className="hidden sm:inline">Simular Usuário</span>
                        <span className="sm:hidden">Simular</span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-80">
                      <div className="space-y-4">
                        <h4 className="font-semibold text-gray-800">Simular Tipo de Usuário</h4>
                        <p className="text-sm text-gray-600">Para testar as funcionalidades, selecione um tipo:</p>
                        <div className="space-y-2">
                          <Button 
                            onClick={() => simulateLogin('admin')} 
                            className="w-full justify-start bg-red-600 hover:bg-red-700"
                            size="sm"
                          >
                            👑 Administrador
                          </Button>
                          <Button 
                            onClick={() => simulateLogin('carrier')} 
                            className="w-full justify-start bg-blue-600 hover:bg-blue-700"
                            size="sm"
                          >
                            🚛 Transportadora
                          </Button>
                          <Button 
                            onClick={() => simulateLogin('driver')} 
                            className="w-full justify-start bg-yellow-600 hover:bg-yellow-700"
                            size="sm"
                          >
                            🚚 Motorista
                          </Button>
                          <Button 
                            onClick={() => simulateLogin('user')} 
                            className="w-full justify-start bg-gray-600 hover:bg-gray-700"
                            size="sm"
                          >
                            👤 Usuário
                          </Button>
                        </div>
                      </div>
                    </PopoverContent>
                  </Popover>
                ) : (
                  <Button 
                    onClick={handleLogout}
                    variant="outline" 
                    className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-300 text-xs sm:text-sm px-3 sm:px-4 py-2"
                  >
                    <LogOut className="w-3 h-3 sm:w-4 sm:h-4 mr-1 sm:mr-2" />
                    <span className="hidden sm:inline">Sair</span>
                    <span className="sm:hidden">Sair</span>
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* ✅ ATUALIZADO: Navigation responsiva */}
          <div className="flex justify-center mb-4 sm:mb-6">
            <div className="bg-white rounded-xl shadow-lg p-1 sm:p-2 border border-gray-200 w-full overflow-x-auto">
              <div className="flex gap-1 min-w-max px-2 sm:px-0">
                {visibleNavigation.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentPageName === item.path;
                  const isNegotiationTab = item.path === 'Negotiation';
                  const isContractedTab = item.path === 'Contracted'; 
                  
                  return (
                    <Link
                      key={item.path}
                      to={createPageUrl(item.path)}
                      onClick={() => {
                        if (isNegotiationTab) {
                          markNotificationsAsRead();
                        }
                        if (isContractedTab) {
                          // Ação de clique depende do tipo de usuário
                          if (currentUser.userType === 'carrier') {
                            markCarrierWinAsRead();
                          } else {
                            markContractedAsRead();
                          }
                        }
                      }}
                      className={`relative flex items-center px-3 sm:px-4 py-2 sm:py-3 rounded-lg transition-all duration-200 whitespace-nowrap font-medium text-xs sm:text-sm ${
                        isActive
                          ? 'bg-gradient-to-r from-green-500 to-green-600 text-white shadow-lg transform scale-105'
                          : 'text-gray-600 hover:bg-green-50 hover:text-green-700'
                      }`}
                    >
                      <Icon className="w-3 h-3 sm:w-4 sm:h-4 mr-1 sm:mr-2 flex-shrink-0" />
                      <span className="hidden sm:inline">{item.name}</span>
                      <span className="sm:hidden">
                        {item.name.length > 8 ? item.name.substring(0, 8) + '...' : item.name}
                      </span>
                      
                      {/* Badges de Notificação */}
                      {isNegotiationTab && notificationCount > 0 && (
                        <span className="absolute -top-1 -right-1 flex h-4 w-4 sm:h-5 sm:w-5 items-center justify-center rounded-full bg-red-500 text-white text-xs font-bold animate-pulse">
                          {notificationCount > 9 ? '9+' : notificationCount}
                        </span>
                      )}

                      {isContractedTab && (currentUser.userType === 'admin' || currentUser.userType === 'user') && contractedNotificationCount > 0 && (
                        <span className="absolute -top-1 -right-1 flex h-4 w-4 sm:h-5 sm:w-5 items-center justify-center rounded-full bg-purple-600 text-white text-xs font-bold animate-pulse">
                          {contractedNotificationCount > 9 ? '9+' : contractedNotificationCount}
                        </span>
                      )}

                      {isContractedTab && currentUser.userType === 'carrier' && carrierWinNotificationCount > 0 && (
                        <span className="absolute -top-1 -right-1 flex h-4 w-4 sm:h-5 sm:w-5 items-center justify-center rounded-full bg-green-500 text-white text-xs font-bold animate-pulse">
                          {carrierWinNotificationCount > 9 ? '9+' : carrierWinNotificationCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-lg overflow-hidden border border-gray-200">
            {children}
          </div>
          
          {/* ✅ NOVO: Botão Voltar ao Topo */}
          {showScrollTop && (
            <Button
              onClick={scrollToTop}
              className="fixed bottom-6 right-6 z-50 w-12 h-12 rounded-full bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white shadow-2xl transition-all duration-300 transform hover:scale-110 focus:outline-none focus:ring-4 focus:ring-green-300"
              aria-label="Voltar ao topo"
            >
              <ChevronUp className="w-6 h-6" />
            </Button>
          )}

          <div className="mt-6 sm:mt-8 text-center text-gray-500 text-xs sm:text-sm">
            <p>© {new Date().getFullYear()} UnionAgro - Sistema de Cotação de Fretes</p>
          </div>
        </div>
      </div>
    </RouteGuard>
  );
}
