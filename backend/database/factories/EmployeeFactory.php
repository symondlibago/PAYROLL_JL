<?php

namespace Database\Factories;

use App\Models\Employee;
use App\Services\PayrollCalculator;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\Employee>
 */
class EmployeeFactory extends Factory
{
    protected $model = Employee::class;

    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $dailyRate = fake()->randomFloat(2, 610, 2000);

        return [
            'id_number' => 'EMP-'.fake()->unique()->numberBetween(1000, 9999),
            'name' => fake()->name(),
            'position' => fake()->randomElement([
                'Software Engineer', 'HR Officer', 'Accountant',
                'Admin Assistant', 'Project Manager',
            ]),
            'age' => fake()->numberBetween(22, 50),
            'birthday' => fake()->date('Y-m-d', '-22 years'),
            'phone_number' => '09'.fake()->numerify('#########'),
            'address' => fake()->address(),
            'group' => 'Group '.fake()->randomElement(['A', 'B', 'C']),
            'date_started' => fake()->date('Y-m-d', '-2 years'),
            'year_started' => (int) fake()->date('Y', '-2 years'),
            'status' => Employee::STATUS_OFFICE,

            'rate' => $dailyRate,
            'monthly_rate' => fake()->randomElement([15000, 18000, 20000, 25000, 30000, 35000]),
            'hourly_rate' => PayrollCalculator::hourlyRateFromDaily($dailyRate),

            'sss' => fake()->numerify('##-#######-#'),
            'philhealth' => fake()->numerify('##-#########-#'),
            'pagibig' => fake()->numerify('####-####-####'),
            'tin' => fake()->numerify('###-###-###-000'),
            'client_name' => fake()->randomElement(['Pizza Hut', 'Dairy Queen', 'Taco Bell', 'Internal']),
            'department_location' => fake()->randomElement([
                'IT Dept', 'Human Resources', 'Finance', 'Admin', 'Operations',
            ]),
            'bank_account_number' => fake()->numerify('##########'),
            'bank_type' => fake()->randomElement(['AUB', 'EAST WEST']),
        ];
    }

    public function office(): static
    {
        return $this->state(fn (array $attributes) => ['status' => Employee::STATUS_OFFICE]);
    }

    public function site(): static
    {
        return $this->state(fn (array $attributes) => ['status' => Employee::STATUS_SITE]);
    }

    /**
     * Fixed rates, for tests that assert on exact peso amounts.
     */
    public function withRate(float $dailyRate): static
    {
        return $this->state(fn (array $attributes) => [
            'rate' => $dailyRate,
            'hourly_rate' => PayrollCalculator::hourlyRateFromDaily($dailyRate),
        ]);
    }
}
