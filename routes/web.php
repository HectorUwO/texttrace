<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

Route::inertia('/', 'home')->name('home');

Route::get('analizar', fn (Request $request) => Inertia::render('analyze', [
    'example' => $request->boolean('ejemplo'),
]))->name('analyze');

Route::middleware(['auth', 'verified'])->group(function () {
    Route::inertia('dashboard', 'dashboard')->name('dashboard');
});

require __DIR__.'/settings.php';
