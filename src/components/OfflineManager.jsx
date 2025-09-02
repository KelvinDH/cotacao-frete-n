const OFFLINE_QUEUE_KEY = 'freight_offline_queue';

const OfflineManager = {
  isOnline() {
    return navigator.onLine;
  },

  getQueue() {
    try {
      const queue = localStorage.getItem(OFFLINE_QUEUE_KEY);
      return queue ? JSON.parse(queue) : [];
    } catch (e) {
      console.error("Could not parse offline queue", e);
      return [];
    }
  },

  saveQueue(queue) {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  },

  addToQueue(action) {
    const queue = this.getQueue();
    // Adiciona um ID único à ação para rastreamento
    action.uniqueId = `local_${Date.now()}`;
    queue.push(action);
    this.saveQueue(queue);
    console.log('Ação offline adicionada à fila:', action);
    return action.uniqueId;
  },
};

export default OfflineManager;