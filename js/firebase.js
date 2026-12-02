
/* =========================================
   BARBERAGENDA
   FIREBASE CONFIGURATION
========================================= */

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
    getAuth
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
    getDatabase,
    ref,
    set,
    get,
    update,
    remove,
    push,
    onValue,
    query,
    orderByChild,
    equalTo,
    runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

import {
    getStorage,
    ref as storageRef,
    uploadBytes,
    getDownloadURL,
    deleteObject
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js";


/* =========================================
   FIREBASE CONFIG
========================================= */

const firebaseConfig = {
    apiKey: "AIzaSyDbwcikxcAms6oFa-nKYV_b85rue_Rj-0E",
    authDomain: "barberagenda-e3155.firebaseapp.com",
    databaseURL: "https://barberagenda-e3155-default-rtdb.firebaseio.com",
    projectId: "barberagenda-e3155",
    storageBucket: "barberagenda-e3155.firebasestorage.app",
    messagingSenderId: "949634950729",
    appId: "1:949634950729:web:1084ac2864915745c0c198"
};


/* =========================================
   INITIALIZE FIREBASE
========================================= */

const app = initializeApp(firebaseConfig);


/* =========================================
   AUTHENTICATION
========================================= */

const auth = getAuth(app);


/* =========================================
   REALTIME DATABASE
========================================= */

const database = getDatabase(app);
const storage = getStorage(app);


/* =========================================
   EXPORTS
========================================= */

export {
    app,
    auth,
    database,
    storage,

    ref,
    set,
    get,
    update,
    remove,
    push,
    onValue,

    query,
    orderByChild,
    equalTo,
    runTransaction,
    storageRef,
    uploadBytes,
    getDownloadURL,
    deleteObject
};
