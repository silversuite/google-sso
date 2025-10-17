import React, { useEffect, useState } from 'react';
import axios from 'axios';

const Dashboard = () => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchMe = async () => {
    try {
      const res = await axios.get('http://localhost:4000/api/me', { withCredentials: true });
      setUser(res.data.user);
    } catch (err) {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMe();
  }, []);

  const logout = async () => {
    await axios.post('http://localhost:4000/auth/logout', {}, { withCredentials: true });
    setUser(null);
  };

  if (loading) return <div style={{ padding: 20 }}>Loading...</div>;
  if (!user) return <div style={{ padding: 20 }}>Not logged in. <a href="/">Sign in</a></div>;

  return (
    <div style={{ padding: 20 }}>
      <h2>Dashboard</h2>
      <img src={user.picture} alt="avatar" style={{ width: 80, borderRadius: '50%' }} />
      <p>Name: {user.name}</p>
      <p>Email: {user.email}</p>
      <button onClick={logout}>Logout</button>
    </div>
  );
};

export default Dashboard;
