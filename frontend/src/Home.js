import React from 'react';

const Home = () => {
  // When clicked, server will redirect to Google
  const startLogin = () => {
    window.location.href = 'http://localhost:4000/auth/google';
  }

  return (
    <div style={{ padding: 20 }}>
      <h1>Welcome</h1>
      <p>Sign in using Google SSO:</p>
      <button onClick={startLogin} style={{ padding: 10, fontSize: 16 }}>
        Sign in with Google
      </button>
    </div>
  );
};

export default Home;
