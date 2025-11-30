import React, { useState, useEffect } from 'react';
import { getAccounts, getPlaylists, generateGoogleAuthUrl, deleteToken, deleteAllTokens } from '../api.js';

const AccountPlaylistPanel = ({ credentials, onAccountChange }) => {
    const [accounts, setAccounts] = useState([]);
    const [playlists, setPlaylists] = useState([]);
    const [selectedAccount, setSelectedAccount] = useState('');
    const [selectedPlaylist, setSelectedPlaylist] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        fetchAccounts();
    }, [credentials]);

    const fetchAccounts = async () => {
        try {
            setLoading(true);
            const response = await getAccounts();
            setAccounts(response.data);
        } catch (error) {
            console.error('Error fetching accounts:', error);
        } finally {
            setLoading(false);
        }
    };

    const fetchPlaylists = async (accountId) => {
        try {
            const response = await getPlaylists(accountId);
            setPlaylists(response.data);
        } catch (error) {
            console.error('Error fetching playlists:', error);
        }
    };

    const handleAccountChange = (event) => {
        const accountId = event.target.value;
        setSelectedAccount(accountId);
        setSelectedPlaylist('');
        onAccountChange(accountId);
        if (accountId) {
            fetchPlaylists(accountId);
        }
    };

    const handlePlaylistChange = (event) => {
        setSelectedPlaylist(event.target.value);
    };

    const handleAddAccount = async () => {
        try {
            const response = await generateGoogleAuthUrl(credentials);
            const authWindow = window.open(response.data.url, '_blank', 'width=600,height=700');

            // Monitor when the auth window closes to refresh accounts
            const checkClosed = setInterval(() => {
                if (authWindow.closed) {
                    clearInterval(checkClosed);
                    handleAuthWindowClosed();
                }
            }, 1000);
        } catch (error) {
            console.error('Error generating auth URL:', error);
        }
    };

    const handleAuthWindowClosed = () => {
        fetchAccounts(); // Refresh accounts after potential new account addition
    };

    const handleDeleteAccount = async (accountId) => {
        if (window.confirm('Apakah Anda yakin ingin menghapus akun ini?')) {
            try {
                await deleteToken(accountId);
                fetchAccounts(); // Refresh accounts
                if (selectedAccount === accountId) {
                    setSelectedAccount('');
                    setSelectedPlaylist('');
                    onAccountChange(''); // Reset selected account in parent
                }
            } catch (error) {
                console.error('Error deleting account:', error);
            }
        }
    };

    const handleDeleteAllAccounts = async () => {
        if (window.confirm('Apakah Anda yakin ingin menghapus semua akun?')) {
            try {
                await deleteAllTokens();
                setAccounts([]); // Clear accounts list
                setSelectedAccount('');
                setSelectedPlaylist('');
                onAccountChange(''); // Reset selected account in parent
            } catch (error) {
                console.error('Error deleting all accounts:', error);
            }
        }
    };

    return (
        <div className="panel-container account-playlist-panel">
            <h3 className="panel-title">Akun & Playlist</h3>

            <div className="action-buttons">
                <button className="btn btn-primary" onClick={handleAddAccount}>
                    Tambah Akun
                </button>
                {accounts.length > 0 && (
                    <button className="btn btn-danger" onClick={handleDeleteAllAccounts}>
                        Hapus Semua
                    </button>
                )}
            </div>

            {loading ? (
                <div className="loading-message">Loading accounts...</div>
            ) : (
                <div className="content-section">
                    <div className="form-group">
                        <label htmlFor="account-select">Pilih Akun YouTube:</label>
                        <div className="select-with-action">
                            <select
                                id="account-select"
                                value={selectedAccount}
                                onChange={handleAccountChange}
                                className="form-select"
                            >
                                <option value="">Pilih Akun</option>
                                {accounts.map(account => (
                                    <option key={account.id} value={account.id}>
                                        {account.name || `Akun ${account.id}`}
                                    </option>
                                ))}
                            </select>
                            {selectedAccount && (
                                <button
                                    className="btn btn-danger btn-small"
                                    onClick={() => handleDeleteAccount(selectedAccount)}
                                >
                                    Hapus
                                </button>
                            )}
                        </div>
                    </div>

                    {selectedAccount && (
                        <div className="form-group">
                            <label htmlFor="playlist-select">Pilih Playlist:</label>
                            <select
                                id="playlist-select"
                                value={selectedPlaylist}
                                onChange={handlePlaylistChange}
                                className="form-select"
                            >
                                <option value="">Default (Unggahan)</option>
                                {playlists.map(playlist => (
                                    <option key={playlist.id} value={playlist.id}>
                                        {playlist.title}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default AccountPlaylistPanel;
