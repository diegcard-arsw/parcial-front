import { Client } from '@stomp/stompjs';
import SockJS from 'sockjs-client';

const socket = new SockJS('http://localhost:8080/tictac-websocket');
const stompClient = new Client({
  webSocketFactory: () => socket,
  debug: (str) => console.log(str),
});

export default stompClient;