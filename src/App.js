import React, { useState, useEffect } from 'react';
import { Client } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import './App.css';

function Square({ value, onSquareClick }) {
  return (
    <button className="square" onClick={onSquareClick}>
      {value}
    </button>
  );
}

function Board({ xIsNext, squares, onPlay }) {
  function handleClick(i) {
    if (calculateWinner(squares) || squares[i]) {
      return;
    }
    const nextSquares = squares.slice();
    if (xIsNext) {
      nextSquares[i] = 'X';
    } else {
      nextSquares[i] = 'O';
    }
    onPlay(nextSquares);
  }

  const winner = calculateWinner(squares);
  let status;
  if (winner) {
    status = 'Winner: ' + winner;
  } else {
    status = 'Next player: ' + (xIsNext ? 'X' : 'O');
  }

  return (
    <>
      <div className="status">{status}</div>
      <div className="board-row">
        <Square value={squares[0]} onSquareClick={() => handleClick(0)} />
        <Square value={squares[1]} onSquareClick={() => handleClick(1)} />
        <Square value={squares[2]} onSquareClick={() => handleClick(2)} />
      </div>
      <div className="board-row">
        <Square value={squares[3]} onSquareClick={() => handleClick(3)} />
        <Square value={squares[4]} onSquareClick={() => handleClick(4)} />
        <Square value={squares[5]} onSquareClick={() => handleClick(5)} />
      </div>
      <div className="board-row">
        <Square value={squares[6]} onSquareClick={() => handleClick(6)} />
        <Square value={squares[7]} onSquareClick={() => handleClick(7)} />
        <Square value={squares[8]} onSquareClick={() => handleClick(8)} />
      </div>
    </>
  );
}

function calculateWinner(squares) {
  const lines = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];
  for (let i = 0; i < lines.length; i++) {
    const [a, b, c] = lines[i];
    if (squares[a] && squares[a] === squares[b] && squares[a] === squares[c]) {
      return squares[a];
    }
  }
  return null;
}

export default function Game() {
  const [history, setHistory] = useState([Array(9).fill(null)]);
  const [currentMove, setCurrentMove] = useState(0);
  const [rooms, setRooms] = useState([]);
  const [client, setClient] = useState(null);
  const [currentRoom, setCurrentRoom] = useState(null);
  const [playerSymbol, setPlayerSymbol] = useState(null);
  const [roomName, setRoomName] = useState('');
  const [connected, setConnected] = useState(false);
  const xIsNext = currentMove % 2 === 0;
  const currentSquares = history[currentMove];

  useEffect(() => {
    const stompClient = new Client({
      webSocketFactory: () => new SockJS('http://localhost:8080/game'),
      onConnect: () => {
        console.log('Connected to WebSocket');
        setConnected(true);

        // Subscribe to all rooms list
        stompClient.subscribe('/topic/rooms', (message) => {
          console.log('Received rooms update:', message.body);
          try {
            const room = JSON.parse(message.body);
            // This receives a single room when created
            setRooms(prevRooms => {
              const exists = prevRooms.find(r => r.id === room.id);
              if (exists) {
                return prevRooms.map(r => r.id === room.id ? room : r);
              }
              return [...prevRooms, room];
            });
          } catch (e) {
            console.error('Error parsing rooms:', e);
          }
        });

        // Subscribe to room updates (for join/leave events)
        stompClient.subscribe('/topic/room-update', (message) => {
          console.log('Received room update:', message.body);
          const updatedRoom = JSON.parse(message.body);
          setRooms(prevRooms => {
            const index = prevRooms.findIndex(r => r.id === updatedRoom.id);
            if (index !== -1) {
              const newRooms = [...prevRooms];
              newRooms[index] = updatedRoom;
              return newRooms;
            }
            return [...prevRooms, updatedRoom];
          });
        });

        // Subscribe to individual room updates
        stompClient.subscribe('/topic/room', (message) => {
          console.log('Received individual room update:', message.body);
          const room = JSON.parse(message.body);
          if (room.id) {
            setRooms(prevRooms => {
              const exists = prevRooms.find(r => r.id === room.id);
              if (exists) {
                return prevRooms.map(r => r.id === room.id ? room : r);
              }
              return [...prevRooms, room];
            });
          }
        });
      },
      onStompError: (error) => {
        console.error('WebSocket error:', error);
        setConnected(false);
      },
      onDisconnect: () => {
        console.log('Disconnected from WebSocket');
        setConnected(false);
      },
    });

    stompClient.activate();
    setClient(stompClient);

    return () => {
      if (stompClient.connected && currentRoom) {
        try {
          stompClient.publish({
            destination: '/app/leave-room',
            body: JSON.stringify(currentRoom.id),
          });
        } catch (e) {
          console.error('Error leaving room on cleanup:', e);
        }
      }
      stompClient.deactivate();
    };
  }, []);

  useEffect(() => {
    if (client && client.connected && currentRoom) {
      console.log('Subscribing to room:', currentRoom.id);
      const subscription = client.subscribe(`/topic/room/${currentRoom.id}`, (message) => {
        console.log('Received room-specific update:', message.body);
        const updatedRoom = JSON.parse(message.body);
        setCurrentRoom(updatedRoom);
        
        if (updatedRoom.history && Array.isArray(updatedRoom.history)) {
          const boardHistory = updatedRoom.history.map(state => state.squares || Array(9).fill(null));
          setHistory(boardHistory);
          setCurrentMove(updatedRoom.currentMove !== undefined ? updatedRoom.currentMove : boardHistory.length - 1);
        }
      });

      return () => {
        subscription.unsubscribe();
      };
    }
  }, [client, currentRoom?.id]);

  const createRoom = () => {
    if (client && client.connected && roomName.trim()) {
      console.log('Creating room:', roomName);
      client.publish({
        destination: '/app/create-room',
        body: JSON.stringify(roomName),
      });
      setRoomName('');
    } else {
      alert('Not connected to server or room name is empty');
    }
  };

  const joinRoom = (roomId) => {
    if (client && client.connected && !currentRoom) {
      console.log('Joining room:', roomId);
      
      const room = rooms.find(r => r.id === roomId);
      if (!room) {
        alert('Room not found');
        return;
      }

      if (room.playerCount >= 2) {
        alert('Room is full');
        return;
      }

      client.publish({
        destination: '/app/join-room',
        body: JSON.stringify(roomId),
      });
      
      const symbol = !room.player1 ? 'X' : 'O';
      console.log('Player symbol:', symbol);
      
      setCurrentRoom(room);
      setPlayerSymbol(symbol);
      
      if (room.history && Array.isArray(room.history)) {
        const boardHistory = room.history.map(state => state.squares || Array(9).fill(null));
        setHistory(boardHistory);
        setCurrentMove(room.currentMove !== undefined ? room.currentMove : boardHistory.length - 1);
      }
    } else if (currentRoom) {
      alert('You are already in a room');
    } else {
      alert('Not connected to server');
    }
  };

  const leaveRoom = () => {
    if (client && client.connected && currentRoom) {
      console.log('Leaving room:', currentRoom.id);
      client.publish({
        destination: '/app/leave-room',
        body: JSON.stringify(currentRoom.id),
      });
      setCurrentRoom(null);
      setPlayerSymbol(null);
      setHistory([Array(9).fill(null)]);
      setCurrentMove(0);
    }
  };

  function handlePlay(nextSquares) {
    if (!currentRoom || !playerSymbol) {
      alert('Please join a room first!');
      return;
    }

    if (!client || !client.connected) {
      alert('Not connected to server');
      return;
    }

    const currentTurnSymbol = xIsNext ? 'X' : 'O';
    if (currentTurnSymbol !== playerSymbol) {
      alert("It's not your turn!");
      return;
    }

    if (calculateWinner(currentSquares)) {
      alert("Game is already over!");
      return;
    }

    // Find which square was changed
    const squareIndex = nextSquares.findIndex((square, idx) => square !== currentSquares[idx]);
    
    if (squareIndex !== -1) {
      console.log('Making move:', { roomId: currentRoom.id, squareIndex, playerSymbol, currentTurn: currentTurnSymbol });
      client.publish({
        destination: '/app/make-move',
        body: JSON.stringify({
          roomId: currentRoom.id,
          squareIndex: squareIndex,
          playerSymbol: playerSymbol,
        }),
      });
    }
  }

  function jumpTo(nextMove) {
    if (client && client.connected && currentRoom) {
      console.log('Jumping to step:', nextMove);
      client.publish({
        destination: '/app/jump-to-step',
        body: JSON.stringify({
          roomId: currentRoom.id,
          stepNumber: nextMove,
        }),
      });
    } else {
      setCurrentMove(nextMove);
    }
  }

  const moves = history.map((squares, move) => {
    let description;
    if (move > 0) {
      description = 'Go to move #' + move;
    } else {
      description = 'Go to game start';
    }
    return (
      <li key={move}>
        <button onClick={() => jumpTo(move)}>{description}</button>
      </li>
    );
  });

  // Calculate player count for each room
  const getRoomPlayerCount = (room) => {
    return room.playerCount || 0;
  };

  return (
    <div>
      <h1>Tic Tac Toe - Multiplayer</h1>
      <p style={{ color: connected ? 'green' : 'red' }}>
        {connected ? '🟢 Connected' : '🔴 Disconnected'}
      </p>
      
      {!currentRoom ? (
        <div>
          <div style={{ marginBottom: '20px' }}>
            <input
              type="text"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              onKeyPress={(e) => e.key === 'Enter' && createRoom()}
              placeholder="Enter room name"
              style={{ marginRight: '10px', padding: '5px' }}
            />
            <button onClick={createRoom} disabled={!connected || !roomName.trim()}>
              Create Room
            </button>
          </div>
          
          <div>
            <h2>Available Rooms ({rooms.length})</h2>
            <ul style={{ listStyle: 'none', padding: 0 }}>
              {Array.isArray(rooms) && rooms.length > 0 ? (
                rooms.map((room) => {
                  const playerCount = getRoomPlayerCount(room);
                  const isFull = playerCount >= 2;
                  
                  return (
                    <li key={room.id} style={{ marginBottom: '10px', padding: '10px', border: '1px solid #ccc' }}>
                      <strong>{room.name}</strong> - Players: {playerCount}/2
                      {!isFull && (
                        <button 
                          onClick={() => joinRoom(room.id)}
                          style={{ marginLeft: '10px' }}
                          disabled={!connected}
                        >
                          Join
                        </button>
                      )}
                      {isFull && <span style={{ marginLeft: '10px', color: 'red' }}>(Full)</span>}
                    </li>
                  );
                })
              ) : (
                <li>No rooms available. Create one to start playing!</li>
              )}
            </ul>
          </div>
        </div>
      ) : (
        <div>
          <div style={{ marginBottom: '20px' }}>
            <h2>Room: {currentRoom.name}</h2>
            <p>You are playing as: <strong>{playerSymbol}</strong></p>
            <p>Players: {getRoomPlayerCount(currentRoom)}/2</p>
            <button onClick={leaveRoom}>Leave Room</button>
          </div>
          
          <div className="game">
            <div className="game-board">
              <Board xIsNext={xIsNext} squares={currentSquares} onPlay={handlePlay} />
            </div>
            <div className="game-info">
              <h3>Move History</h3>
              <ol>{moves}</ol>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}