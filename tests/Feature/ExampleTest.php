<?php

use Inertia\Testing\AssertableInertia as Assert;

test('home displays the text analyzer', function () {
    $this->get(route('home'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('home')
            ->where('auth.user', null)
        );
});
